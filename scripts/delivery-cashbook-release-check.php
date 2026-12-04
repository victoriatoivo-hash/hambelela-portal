<?php
declare(strict_types=1);
// Rendered only by the release runner for a single short-lived, fixed operation.
ini_set('display_errors','0');
header('Cache-Control: private, no-store');
header('Content-Type: application/json');
if($_SERVER['REQUEST_METHOD']!=='POST' || time()>__RELEASE_EXPIRY__ ||
   !hash_equals('__RELEASE_HASH__',hash('sha256',(string)($_POST['token']??'')))){http_response_code(403);exit;}
try{
    require dirname(__DIR__,2).'/shared/database.php';
    require BASE_PATH.'/shared/delivery/ReleaseFlags.php';
    if(!DELIVERY_ENABLED)throw new RuntimeException('Delivery disabled');
    $db=db();
    $db->query('SELECT SUM(n) OVER(ORDER BY n) FROM (SELECT 1 n) t')->fetchColumn();
    $result=['ok'=>true];
    if('__RELEASE_MODE__'==='preflight'){
        // Return counts only. Keep cash values, notes and customer references inside the portal.
        $columns=$db->query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=DATABASE()
            AND ((table_name='ops_orders' AND column_name IN ('shipping_total','shipping_tax_total'))
            OR (table_name='delivery_jobs' AND column_name IN ('additional_delivery','customer_name'))
            OR (table_name='ops_cash_book_entries' AND column_name IN ('recorded_by','created_by_user_id','created_by_name','cash_out'))) ORDER BY table_name,column_name");
        $result['source_columns']=$columns->fetchAll(PDO::FETCH_NUM);
        $checks=[
            'confirmed_allocations'=>"SELECT COUNT(*) FROM delivery_cash_handovers WHERE state='confirmed' AND received_at>='2026-11-30 22:00:00'",
            'driver_records'=>"SELECT COUNT(*) FROM delivery_driver_handovers WHERE created_at>='2026-11-30 22:00:00'",
            'reconciled_cash_fees'=>"SELECT COUNT(*) FROM delivery_receipts WHERE status='reconciled' AND LOWER(payment_method)='cash' AND delivery_fee_cents>0 AND reconciled_at>='2026-11-30 22:00:00'",
            'partner_fee_settlements'=>"SELECT COUNT(*) FROM delivery_ledger WHERE account='fee_received' AND event_key LIKE 'settlement:%' AND created_at>='2026-12-01'",
            'bookkeeping_cash_candidates'=>"SELECT COUNT(*) FROM ops_cash_book_entries WHERE transaction_date>='2026-12-01' AND cash_in>0 AND LOWER(CONCAT_WS(' ',description,notes)) REGEXP 'deliver|driver|tedlaser'",
        ];
        // Independently confirmed older payments would need matching to a batch before this cutover.
        $credited=(int)$db->query("SELECT COUNT(*) FROM delivery_cashbook_receipts c JOIN delivery_jobs j ON j.id=c.delivery_id WHERE j.scheduled_date<'2026-12-04' OR c.received_at<'2026-12-03 22:00:00'")->fetchColumn();
        $credited+=(int)$db->query("SELECT COUNT(*) FROM delivery_cashbook_bookkeeping_fees f LEFT JOIN delivery_jobs j ON j.id=f.delivery_id WHERE f.amount_cents>0 AND (j.scheduled_date<'2026-12-04' OR f.received_at<'2026-12-03 22:00:00')")->fetchColumn();
        if($credited>0)throw new RuntimeException('Previously confirmed historical payments need matching before payout cutover.');
        foreach($checks as $key=>$sql){
            try{$result[$key]=(int)$db->query($sql)->fetchColumn();}
            catch(PDOException $error){if($error->getCode()!=='42S02')throw $error;$result[$key]=null;}
        }
    }
    if('__RELEASE_MODE__'==='schema'){
        $migration=base64_decode('__MIGRATION_SQL__',true);
        if(hash('sha256',$migration)!=='__MIGRATION_HASH__')throw new RuntimeException('Unexpected migration');
        foreach(explode(';',$migration) as $sql)if(trim($sql)!=='')$db->exec($sql);
    }
    if('__RELEASE_MODE__'==='deploy'){
        require BASE_PATH.'/shared/delivery/AccountingService.php';
        require BASE_PATH.'/shared/delivery/CashbookHistory.php';
        \Hambelela\Delivery\CashbookHistory::load($db);
        $book=new \Hambelela\Delivery\Cashbook($db);
        $today=(new DateTimeImmutable('now',new DateTimeZone('Africa/Windhoek')))->format('Y-m-d');
        $book->sheet('2026-12-01',$today,1,1);
        $book->pendingCount();
        $result['bookkeeping_payouts']=(int)$db->query('SELECT COUNT(*)'.\Hambelela\Delivery\Cashbook::PAYOUT_ROWS)->fetchColumn();
        $result['example_payout_matches']=(int)$db->query('SELECT COUNT(*)'.\Hambelela\Delivery\Cashbook::PAYOUT_ROWS.' AND k.cash_out=520')->fetchColumn();
        $result['imported_receipts']=(int)$db->query('SELECT COUNT(*) FROM delivery_cashbook_receipts WHERE source_receipt_id IS NOT NULL')->fetchColumn();
        $result['paid_expenses']=(int)$db->query('SELECT COUNT(*) FROM delivery_expenses e JOIN delivery_cashbook_start b ON b.id=1 WHERE e.paid=1 AND e.paid_at>=b.started_at AND e.paid_at<=b.activated_at')->fetchColumn();
    }
    echo json_encode($result);
}catch(Throwable $e){error_log('Delivery cashbook deployment: '.$e->getMessage());http_response_code(500);echo json_encode(['ok'=>false,'type'=>get_class($e),'code'=>$e->getCode(),'line'=>$e->getLine(),'file'=>basename($e->getFile())]);}
