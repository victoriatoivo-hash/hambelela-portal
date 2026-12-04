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
        $checks=[
            'confirmed_allocations'=>"SELECT COUNT(*) FROM delivery_cash_handovers WHERE state='confirmed' AND received_at>='2026-11-30 22:00:00'",
            'driver_records'=>"SELECT COUNT(*) FROM delivery_driver_handovers WHERE created_at>='2026-11-30 22:00:00'",
            'reconciled_cash_fees'=>"SELECT COUNT(*) FROM delivery_receipts WHERE status='reconciled' AND LOWER(payment_method)='cash' AND delivery_fee_cents>0 AND reconciled_at>='2026-11-30 22:00:00'",
            'partner_fee_settlements'=>"SELECT COUNT(*) FROM delivery_ledger WHERE account='fee_received' AND event_key LIKE 'settlement:%' AND created_at>='2026-12-01'",
            'bookkeeping_cash_candidates'=>"SELECT COUNT(*) FROM ops_cash_book_entries WHERE transaction_date>='2026-12-01' AND cash_in>0 AND LOWER(CONCAT_WS(' ',description,notes)) REGEXP 'deliver|driver|tedlaser'",
        ];
        // Identify payout wording without exporting free text or financial records.
        $rows=$db->query("SELECT transaction_date,description,notes,(cash_out=520) sample FROM ops_cash_book_entries
            WHERE transaction_date>='2026-12-01' AND transaction_date<'2026-12-05' AND archived_at IS NULL
              AND COALESCE(status,'active')='active' AND cash_out>0
              AND (cash_out=520 OR LOWER(CONCAT_WS(' ',description,notes)) REGEXP 'deliver|driver|moses|rider|courier')");
        $result['payout_labels']=[];
        foreach($rows as $row){
            $words=[];
            foreach(['description','notes'] as $field){
                preg_match_all('/[a-z]+/',strtolower((string)$row[$field]),$tokens);
                $vocabulary=explode(' ','total delivery deliveries out cash driver drivers moses courier payout fees fee for transfer fuel petrol collection transport payment paid money handover bike goods deposit daily fund funds rider received sent to from');
                $words[$field]=implode(' ',array_intersect($tokens[0],$vocabulary));
            }
            $result['payout_labels'][]=[$row['transaction_date']<'2026-12-04'?'history':'cutover',(bool)$row['sample'],$words];
        }
        $result['already_confirmed_historical_fees']=(int)$db->query("SELECT (SELECT COUNT(*) FROM delivery_cashbook_receipts WHERE received_at<'2026-12-03 22:00:00')+(SELECT COUNT(*) FROM delivery_cashbook_bookkeeping_fees WHERE amount_cents>0 AND received_at<'2026-12-03 22:00:00')")->fetchColumn();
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
        $result['bookkeeping_to_review']=count($book->historicalSources());
        $result['imported_receipts']=(int)$db->query('SELECT COUNT(*) FROM delivery_cashbook_receipts WHERE source_receipt_id IS NOT NULL')->fetchColumn();
        $result['paid_expenses']=(int)$db->query('SELECT COUNT(*) FROM delivery_expenses e JOIN delivery_cashbook_start b ON b.id=1 WHERE e.paid=1 AND e.paid_at>=b.started_at AND e.paid_at<=b.activated_at')->fetchColumn();
    }
    echo json_encode($result);
}catch(Throwable $e){error_log('Delivery cashbook deployment: '.$e->getMessage());http_response_code(500);echo json_encode(['ok'=>false,'type'=>get_class($e),'code'=>$e->getCode(),'line'=>$e->getLine(),'file'=>basename($e->getFile())]);}
