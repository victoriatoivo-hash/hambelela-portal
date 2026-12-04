<?php
declare(strict_types=1);
namespace Hambelela\Delivery;

/** The desk records custody separately from order settlement or driver collection. */
final class Cashbook
{
    public const FEE = "CASE
        WHEN j.source='partner' THEN COALESCE(j.fee_cents,4000)
        WHEN j.fee_order_component_cents>0 OR j.additional_delivery=1 THEN j.fee_order_component_cents
        WHEN EXISTS(SELECT 1 FROM delivery_events v WHERE v.delivery_id=j.id AND v.event_type='arranged'
            AND (JSON_UNQUOTE(JSON_EXTRACT(v.metadata_json,'$.shipping_verification.included_cents'))='0'
              OR JSON_UNQUOTE(JSON_EXTRACT(v.metadata_json,'$.order_dispatch.fee_snapshot_cents'))='0')) THEN 0
        WHEN COALESCE(o.shipping_total,0)+COALESCE(o.shipping_tax_total,0)>0
            THEN ROUND((COALESCE(o.shipping_total,0)+COALESCE(o.shipping_tax_total,0))*100)
        ELSE 4000 END";
    public const REFERENCE = "COALESCE(NULLIF(o.order_number,''),NULLIF(j.partner_reference,''),j.public_reference)";
    public const CONFIRM_FROM = '2026-12-04';
    public const ELIGIBLE = "j.status NOT IN ('cancelled','failed') AND j.scheduled_date>='".self::CONFIRM_FROM."'";
    public const FIRST_DAY = '2026-12-01';
    public static function effectiveTime(string $value):?string
    {
        if($value==='')return null;
        $zone=new \DateTimeZone('Africa/Windhoek');
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i',$value,$zone);
        if(!$date || $date->format('Y-m-d\TH:i')!==$value || $date->format('Y-m-d')<self::FIRST_DAY || $date>new \DateTimeImmutable('now',$zone)){
            throw new \DomainException('Choose a time from 1 December 2026 through now (Namibia time).');
        }
        return $date->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }

    private \PDO $db;
    public function __construct(\PDO $db){$this->db=$db;}

    private function rows(string $sql,array $params=[]):array
    {
        $query=$this->db->prepare($sql);
        $query->execute($params);
        return $query->fetchAll(\PDO::FETCH_ASSOC);
    }

    // Pre-cutover cash left the shop till in batches. Keep one movement per original entry.
    public const PAYOUT_ROWS=" FROM ops_cash_book_entries k
        WHERE k.transaction_date>='".self::FIRST_DAY."' AND k.transaction_date<'".self::CONFIRM_FROM."'
          AND k.archived_at IS NULL AND COALESCE(k.status,'active')='active' AND k.cash_out>0
          AND LOWER(k.description) REGEXP '(^|[^a-z])(deliveries[[:space:]]+for|moses[[:space:]]+deliver(y|ies))([^a-z]|$)'
          AND LOWER(k.description) NOT REGEXP 'petrol|fuel|repair|maintenance|deposit|refund'";

    // An already-open copy of the previous page may still ask for its retired cash-in queue.
    public function historicalSources():array {return [];}

    public const RECEIPTS="SELECT delivery_id,amount_cents FROM delivery_cashbook_receipts
        UNION ALL SELECT delivery_id,amount_cents FROM delivery_cashbook_bookkeeping_fees WHERE delivery_id IS NOT NULL";

    private const JOBS=" FROM delivery_jobs j CROSS JOIN delivery_cashbook_start b
        LEFT JOIN ops_orders o ON o.id=j.order_id
        LEFT JOIN delivery_partners p ON p.id=j.partner_id
        LEFT JOIN (SELECT delivery_id,SUM(amount_cents) received FROM (".self::RECEIPTS.") fee_rows GROUP BY delivery_id) r ON r.delivery_id=j.id
        WHERE b.id=1 AND ".self::ELIGIBLE." AND ".self::FEE.">COALESCE(r.received,0)";

    public function pendingCount():int
    {
        $today=(new \DateTimeImmutable('today',new \DateTimeZone('Africa/Windhoek')))->format('Y-m-d');
        return (int)$this->rows('SELECT COUNT(*) n'.self::JOBS.' AND (j.scheduled_date<=? OR j.delivered_at IS NOT NULL)',[$today])[0]['n'];
    }

    // A delivery-accounting expense and its reversal already have immutable ledger entries.
    // The opening float covers expenses incurred before this book started.
    private const MOVEMENTS="SELECT c.received_at stamp,c.recorded_at logged_at,1 kind,c.id,c.order_reference reference,
            c.amount_cents amount,c.employee_id,c.note description
        FROM delivery_cashbook_receipts c
        UNION ALL SELECT f.received_at,f.confirmed_at,3,f.id,f.order_reference,f.amount_cents,f.confirmed_by,
            CONCAT('Delivery fee from Bookkeeping #',f.bookkeeping_id) FROM delivery_cashbook_bookkeeping_fees f WHERE f.amount_cents>0
        UNION ALL SELECT DATE_SUB(k.transaction_date,INTERVAL 2 HOUR),DATE_SUB(k.transaction_date,INTERVAL 2 HOUR),
            4,k.id,CONCAT('Bookkeeping #',k.id),CAST(ROUND(k.cash_out*100) AS SIGNED),k.recorded_by,'Delivery payout from shop till'".self::PAYOUT_ROWS."
        UNION ALL SELECT b.started_at,b.opened_at,0,b.id,'Opening float',b.opening_cents,b.opened_by,'Opening cash counted'
            FROM delivery_cashbook_start b WHERE b.opened_at IS NOT NULL
        UNION ALL SELECT IF(l.reversal_of IS NULL,x.paid_at,x.reversed_at),IF(l.reversal_of IS NULL,COALESCE(d.recorded_at,x.paid_at),x.reversed_at),2,l.id,x.category,-l.amount_cents,l.employee_id,
            CASE WHEN l.reversal_of IS NULL THEN x.description ELSE CONCAT('Reversal: ',COALESCE(l.reason,x.description)) END
            FROM delivery_ledger l JOIN delivery_expenses x ON x.id=l.expense_id
            LEFT JOIN delivery_cashbook_expense_log d ON d.expense_id=x.id
            JOIN delivery_cashbook_start b ON b.id=1 AND x.paid_at>=b.started_at
            WHERE l.account='expense_paid'";

    public function sheet(string $from,string $to,int $pendingPage,int $historyPage):array
    {
        AccountingService::date($from);
        AccountingService::date($to);
        if($from>$to)throw new \DomainException('Choose an end date on or after the start date.');
        $local=new \DateTimeZone('Africa/Windhoek');
        $utc=new \DateTimeZone('UTC');
        $start=(new \DateTimeImmutable($from,$local))->setTimezone($utc)->format('Y-m-d H:i:s');
        $end=(new \DateTimeImmutable($to,$local))->modify('+1 day')->setTimezone($utc)->format('Y-m-d H:i:s');
        $p=(max(1,min(1000000,$pendingPage))-1)*50;
        $h=(max(1,min(1000000,$historyPage))-1)*50;
        $movements=self::MOVEMENTS;
        $this->db->beginTransaction();
        try {
            $book=$this->rows('SELECT * FROM delivery_cashbook_start WHERE id=1')[0];
            $fees=$this->rows('SELECT j.id,j.customer_name,'.self::REFERENCE.' reference,COALESCE(p.name,\'Hambelela\') source,j.status,j.fee_payer,j.scheduled_date,'
                .self::FEE." fee,COALESCE(r.received,0) received".self::JOBS." ORDER BY j.scheduled_date,j.id LIMIT 51 OFFSET $p");
            $balance=$this->rows("SELECT COALESCE(SUM(IF(kind<>0 AND stamp<?,amount,0)),0) opening,
                COALESCE(SUM(IF(kind<>0 AND stamp>=? AND stamp<? AND amount>0,amount,0)),0) cash_in,
                COALESCE(SUM(IF(stamp>=? AND stamp<? AND amount<0,-amount,0)),0) cash_out
                FROM ($movements) m",[$start,$start,$end,$start,$end])[0];
            if($book['started_at']<$end && $book['opening_cents']!==null){
                $balance['opening']+=(int)$book['opening_cents'];
            }
            $history=$this->rows("SELECT m.*,e.full_name,
                SUM(IF(kind=0,0,amount)) OVER(ORDER BY stamp,kind,m.id ROWS UNBOUNDED PRECEDING) period_balance
                FROM ($movements) m LEFT JOIN ops_employees e ON e.id=m.employee_id
                WHERE stamp>=? AND stamp<? ORDER BY stamp DESC,kind DESC,m.id DESC LIMIT 51 OFFSET $h",[$start,$end]);
            $delivered=(int)$this->rows("SELECT COUNT(*) n FROM delivery_jobs WHERE status IN ('delivered','awaiting_reconciliation','completed')
                AND COALESCE(delivered_at,completed_at)>=? AND COALESCE(delivered_at,completed_at)<?",[$start,$end])[0]['n'];
            $this->db->commit();
            return compact('book','fees','balance','history','delivered');
        }catch(\Throwable $e){$this->db->rollBack();throw $e;}
    }
}
