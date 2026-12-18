<?php
declare(strict_types=1);
namespace Hambelela\Delivery;

/** Corrections never remove original ledger entries or change linked receipts. */
trait CashbookCorrections
{
    private function manualCashbookRows(string $kind,?int $id=null,bool $lock=false):array
    {
        if($kind==='opening'){
            $sql="SELECT 'opening' entry_kind,b.id entry_id,0 ledger_id,b.opening_cents amount_cents,
                COALESCE(s.effective_at,b.started_at) effective_at,
                COALESCE(s.note,'Opening cash counted') note,'Opening float' category,
                COALESCE(s.trashed,0) trashed,COALESCE(s.revision,0) revision
                FROM delivery_cashbook_start b LEFT JOIN delivery_cashbook_entry_state s
                  ON s.entry_kind='opening' AND s.entry_id=b.id
                WHERE b.opened_at IS NOT NULL AND b.opening_cents IS NOT NULL";
            if($id!==null)$sql.=' AND b.id=?';
        }elseif($kind==='expense'){
            $sql="SELECT 'expense' entry_kind,x.id entry_id,l.id ledger_id,x.amount_cents,x.paid_at effective_at,
                x.description note,x.category,COALESCE(s.trashed,0) trashed,COALESCE(s.revision,0) revision
                FROM delivery_expenses x JOIN delivery_cashbook_expense_log d ON d.expense_id=x.id
                JOIN delivery_ledger l ON l.expense_id=x.id AND l.event_key=CONCAT('expense:',x.id)
                  AND l.account='expense_paid' AND l.reversal_of IS NULL
                LEFT JOIN delivery_cashbook_entry_state s ON s.entry_kind='expense' AND s.entry_id=x.id
                WHERE x.paid=1 AND x.reversed_at IS NULL AND l.delivery_id IS NULL AND l.receipt_id IS NULL AND l.partner_id IS NULL";
            if($id!==null)$sql.=' AND x.id=?';
        }else{throw new \DomainException('Only manual opening floats and cashbook expenses can be changed here.');}
        $rows=$this->rows($sql.($lock?' FOR UPDATE':''),$id===null?[]:[$id]);
        foreach($rows as &$r){
            foreach(['entry_id','ledger_id','amount_cents','trashed','revision'] as $field)$r[$field]=(int)$r[$field];
            $r['version']=hash('sha256',json_encode($r,JSON_THROW_ON_ERROR));
        }
        return $rows;
    }

    public function cashbookManualEntries(array $actor):array
    {
        if(!DeliveryPolicy::can($actor,'delivery_cashbook_correct'))throw new \DomainException('Owner/Admin permission required.');
        return array_merge($this->manualCashbookRows('opening'),$this->manualCashbookRows('expense'));
    }

    public function correctCashbookEntry(array $actor,string $uuid,array $body):array
    {
        if(!DeliveryPolicy::can($actor,'delivery_cashbook_correct'))throw new \DomainException('Owner/Admin permission required.');
        $kind=(string)($body['entry_kind']??'');$id=(int)($body['entry_id']??0);
        $operation=(string)($body['operation']??'');$reason=trim((string)($body['reason']??''));
        if(!in_array($kind,['opening','expense'],true)||$id<1||!in_array($operation,['edit','trash','restore'],true))throw new \DomainException('Invalid manual cashbook correction.');
        if($reason===''||strlen($reason)>500)throw new \DomainException('A reason of up to 500 bytes is required.');
        return $this->run($actor,'delivery_cashbook_correct',$uuid,'cashbook_'.$operation,$body,function()use($actor,$uuid,$body,$kind,$id,$operation,$reason){
            // Lock the common book first, then the source row. Edits are optimistic as well as transactional.
            $book=$this->rows('SELECT * FROM delivery_cashbook_start WHERE id=1 FOR UPDATE')[0];
            $rows=$this->manualCashbookRows($kind,$id,true);$before=$rows[0]??null;
            if(!$before)throw new \DomainException('This entry is read-only, reversed or unavailable.');
            if(!hash_equals($before['version'],(string)($body['version']??'')))throw new \DomainException('This entry changed. Refresh before trying again.');
            if(($operation==='restore')!==((bool)$before['trashed']))throw new \DomainException('This action is not available in the current entry state.');
            $amount=$before['amount_cents'];$stamp=$before['effective_at'];$note=$before['note'];$category=$before['category'];
            if($operation==='edit'){
                $amount=DeliveryPolicy::cents((string)($body['amount']??''));
                if($kind==='expense' && $amount<1)throw new \DomainException('Expense amount must be positive.');
                $stamp=Cashbook::effectiveTime((string)($body['effective_time']??''));
                if($stamp===null)throw new \DomainException('Entry date and time are required.');
                if($kind==='expense' && $stamp<$book['started_at'])throw new \DomainException('Expense date cannot be before the cashbook started.');
                $note=trim((string)($body['note']??''));
                if(strlen($note)>2000)throw new \DomainException('Notes must be no longer than 2000 bytes.');
                if($kind==='expense'){
                    $category=(string)($body['category']??'');
                    if(!in_array($category,['Fuel','Airtime / Data','Bike Maintenance','Repair','Parking','Other'],true))throw new \DomainException('Choose a valid expense category.');
                }
            }
            $trashed=$operation==='trash'?1:0;
            if($kind==='opening'){
                $this->write('UPDATE delivery_cashbook_start SET opening_cents=? WHERE id=?',[$amount,$id]);
            }else{
                $day=(new \DateTimeImmutable($stamp,new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone('Africa/Windhoek'))->format('Y-m-d');
                $this->write('UPDATE delivery_expenses SET amount_cents=?,expense_date=?,paid_at=?,description=?,category=? WHERE id=?',[$amount,$day,$stamp,$note,$category,$id]);
                $net=(int)$this->rows("SELECT COALESCE(SUM(amount_cents),0) n FROM delivery_ledger WHERE expense_id=? AND account='expense_paid'",[$id])[0]['n'];
                $expected=$before['trashed']?0:$before['amount_cents'];
                if($net!==$expected)throw new \DomainException('Expense ledger does not reconcile; no changes were saved.');
                $delta=($trashed?0:$amount)-$net;
                if($delta!==0)$this->write("INSERT INTO delivery_ledger(event_key,expense_id,account,amount_cents,employee_id,reason) VALUES(?,?,'expense_paid',?,?,?)",
                    ['cashbook-adjust:'.$uuid,$id,$delta,$actor['id'],$reason]);
            }
            $this->write('INSERT INTO delivery_cashbook_entry_state(entry_kind,entry_id,revision,trashed,effective_at,note,updated_at,updated_by)
                VALUES(?,?,1,?,?,?,UTC_TIMESTAMP(),?) ON DUPLICATE KEY UPDATE revision=revision+1,trashed=VALUES(trashed),effective_at=VALUES(effective_at),note=VALUES(note),updated_at=UTC_TIMESTAMP(),updated_by=VALUES(updated_by)',
                [$kind,$id,$trashed,$stamp,$note,$actor['id']]);
            $after=$this->manualCashbookRows($kind,$id)[0];
            $this->write('INSERT INTO delivery_cashbook_entry_audit(entry_kind,entry_id,action,reason,employee_id,changed_at,before_json,after_json) VALUES(?,?,?,?,?,UTC_TIMESTAMP(),?,?)',
                [$kind,$id,$operation,$reason,$actor['id'],json_encode($before,JSON_THROW_ON_ERROR),json_encode($after,JSON_THROW_ON_ERROR)]);
            return ['entry_kind'=>$kind,'entry_id'=>$id,'operation'=>$operation,'before'=>$before,'after'=>$after,'reason'=>$reason];
        });
    }

    public function cashbookEntryHistory(array $actor,string $kind,int $id):array
    {
        if(!DeliveryPolicy::can($actor,'delivery_cashbook_correct'))throw new \DomainException('Owner/Admin permission required.');
        return $this->rows('SELECT a.*,e.full_name FROM delivery_cashbook_entry_audit a LEFT JOIN ops_employees e ON e.id=a.employee_id WHERE entry_kind=? AND entry_id=? ORDER BY a.id DESC',[$kind,$id]);
    }
}
