<?php
declare(strict_types=1);
namespace Hambelela\Delivery;

require_once __DIR__.'/Cashbook.php';

/** One-time release import of counted cash handovers. Safe to retry. */
final class CashbookHistory
{
    public static function load(\PDO $db):int
    {
        $db->beginTransaction();
        try{
            $book=$db->query('SELECT * FROM delivery_cashbook_start WHERE id=1 FOR UPDATE')->fetch(\PDO::FETCH_ASSOC);
            if(!$book)throw new \RuntimeException('Missing cashbook opening record.');
            if($book['history_loaded_at']!==null){$db->commit();return 0;}
            $hasAllocations=(bool)$db->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='delivery_cash_allocations'")->fetchColumn();
            $total='(r.order_goods_cents+r.delivery_fee_cents+r.partner_cod_cents)';
            $sql="SELECT r.id receipt_id,j.id job_id,".Cashbook::REFERENCE." reference,".Cashbook::FEE." fee,
                    r.delivery_fee_cents,e.employee_id,e.created_at
                FROM delivery_events e JOIN delivery_receipts r ON r.delivery_id=e.delivery_id
                    AND r.id=CAST(JSON_UNQUOTE(JSON_EXTRACT(e.metadata_json,'$.receipt_id')) AS UNSIGNED)
                JOIN delivery_jobs j ON j.id=r.delivery_id LEFT JOIN ops_orders o ON o.id=j.order_id
                WHERE e.event_type='cash_handover' AND e.employee_id IS NOT NULL AND e.created_at BETWEEN ? AND ?
                    AND r.status IN ('reconciled','collected') AND LOWER(r.payment_method)='cash' AND r.delivery_fee_cents>0
                    AND CAST(JSON_UNQUOTE(JSON_EXTRACT(e.metadata_json,'$.counted_cents')) AS SIGNED)=$total
                    AND CAST(JSON_UNQUOTE(JSON_EXTRACT(e.metadata_json,'$.expected_cents')) AS SIGNED)=$total";
            if($hasAllocations){
                $sql.=" AND (NOT EXISTS(SELECT 1 FROM delivery_cash_allocations a WHERE a.receipt_id=r.id)
                    OR $total=(SELECT SUM(a.allocated_minor) FROM delivery_cash_allocations a JOIN delivery_cash_handovers h
                        ON h.id=a.handover_id WHERE a.receipt_id=r.id AND h.state='confirmed'))";
            }else{
                $sql.=" AND JSON_EXTRACT(e.metadata_json,'$.cash_phase11') IS NULL";
            }
            $events=$db->prepare($sql.' ORDER BY e.created_at,e.id');
            $events->execute([$book['started_at'],$book['activated_at']]);
            $balance=$db->prepare('SELECT COALESCE(SUM(amount_cents),0) total, COUNT(CASE WHEN source_receipt_id=? THEN 1 END) imported FROM delivery_cashbook_receipts WHERE delivery_id=?');
            $post=$db->prepare("INSERT INTO delivery_cashbook_receipts(delivery_id,order_reference,fee_snapshot_cents,amount_cents,note,employee_id,received_at,recorded_at,source_receipt_id)
                VALUES(?,?,?,?,'Confirmed cash handover',?,?,UTC_TIMESTAMP(),?)");
            $count=0;
            foreach($events->fetchAll(\PDO::FETCH_ASSOC) as $r){
                $balance->execute([$r['receipt_id'],$r['job_id']]);
                $prior=$balance->fetch(\PDO::FETCH_ASSOC);
                $amount=min((int)$r['delivery_fee_cents'],(int)$r['fee']-(int)$prior['total']);
                if($prior['imported'] || $amount<=0)continue;
                $post->execute([$r['job_id'],$r['reference'],$r['fee'],$amount,$r['employee_id'],$r['created_at'],$r['receipt_id']]);
                $count++;
            }
            $db->exec('UPDATE delivery_cashbook_start SET history_loaded_at=UTC_TIMESTAMP() WHERE id=1');
            $db->commit();
            return $count;
        }catch(\Throwable $error){$db->rollBack();throw $error;}
    }
}
