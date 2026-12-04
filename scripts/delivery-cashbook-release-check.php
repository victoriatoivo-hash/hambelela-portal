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
    if('__RELEASE_MODE__'==='deploy'){
        require BASE_PATH.'/shared/delivery/AccountingService.php';
        require BASE_PATH.'/shared/delivery/CashbookHistory.php';
        $migration=file_get_contents(BASE_PATH.'/database/delivery/014-front-cashbook.sql');
        if(hash('sha256',$migration)!=='__MIGRATION_HASH__')throw new RuntimeException('Unexpected migration');
        foreach(explode(';',$migration) as $sql)if(trim($sql)!=='')$db->exec($sql);
        \Hambelela\Delivery\CashbookHistory::load($db);
        $book=new \Hambelela\Delivery\Cashbook($db);
        $today=(new DateTimeImmutable('now',new DateTimeZone('Africa/Windhoek')))->format('Y-m-d');
        $book->sheet('2026-12-01',$today,1,1);
        $book->pendingCount();
        $result['imported_receipts']=(int)$db->query('SELECT COUNT(*) FROM delivery_cashbook_receipts WHERE source_receipt_id IS NOT NULL')->fetchColumn();
        $result['paid_expenses']=(int)$db->query('SELECT COUNT(*) FROM delivery_expenses e JOIN delivery_cashbook_start b ON b.id=1 WHERE e.paid=1 AND e.paid_at>=b.started_at AND e.paid_at<=b.activated_at')->fetchColumn();
    }
    echo json_encode($result);
}catch(Throwable $e){error_log('Delivery cashbook deployment: '.$e->getMessage());http_response_code(500);echo json_encode(['ok'=>false,'type'=>get_class($e),'code'=>$e->getCode(),'line'=>$e->getLine(),'file'=>basename($e->getFile())]);}
