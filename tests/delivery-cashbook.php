<?php
declare(strict_types=1);
use Hambelela\Delivery\AccountingService;
use Hambelela\Delivery\Cashbook;
use Hambelela\Delivery\DeliveryPolicy;
use Hambelela\Delivery\PartnerAccess;

require __DIR__.'/../shared/delivery/AccountingService.php';
require __DIR__.'/../shared/delivery/PartnerAccess.php';
require __DIR__.'/../shared/delivery/CashbookHistory.php';
$dsn=getenv('TEDLASER_TEST_DSN')?:'mysql:host=127.0.0.1;port=3318';
if(!preg_match('/^mysql:host=127\.0\.0\.1;port=\d+$/D',$dsn))throw new RuntimeException('Loopback test database required.');
$db=new PDO($dsn,'root',getenv('TEDLASER_TEST_PASSWORD')?:'',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
$name='cashbook_test_'.bin2hex(random_bytes(6));
function ok(bool $result,string $label):void{if(!$result)throw new RuntimeException($label);echo "PASS $label\n";}
function denied(callable $action,string $label):void{try{$action();}catch(DomainException $e){ok(true,$label);return;}throw new RuntimeException($label);}
function uuid():string{return '11111111-0000-4000-8000-'.bin2hex(random_bytes(6));}
$db->exec('CREATE DATABASE '.$name);
try{
    $db->exec('USE '.$name);
    $db->exec("CREATE TABLE ops_roles(id INT PRIMARY KEY,role_key VARCHAR(80)); CREATE TABLE ops_employees(id INT PRIMARY KEY,role_id INT,status VARCHAR(30),full_name VARCHAR(190)); CREATE TABLE ops_permissions(id INT PRIMARY KEY,permission_key VARCHAR(80)); CREATE TABLE ops_orders(id INT PRIMARY KEY,order_number VARCHAR(190)); CREATE TABLE ops_security_events(id INT AUTO_INCREMENT PRIMARY KEY,event_type VARCHAR(100),employee_id INT,metadata_json JSON);
        INSERT INTO ops_roles VALUES(1,'owner_admin'),(2,'front_desk_admin_employee'),(3,'delivery_driver');
        INSERT INTO ops_employees VALUES(1,1,'active','Owner'),(2,2,'active','Front'),(3,3,'active','Driver'); INSERT INTO ops_orders VALUES(1,'WC-42'),(2,'WC-43')");
    $db->exec(file_get_contents(__DIR__.'/fixtures/tedlaser-delivery-schema.sql'));
    $migration=file_get_contents(__DIR__.'/../database/delivery/014-front-cashbook.sql');

    $db->exec("INSERT INTO delivery_partners(id,name,code,created_by_employee_id) VALUES(1,'Tedlaser','TEDLASER',1);
        INSERT INTO delivery_partner_users(id,partner_id,display_name,email,password_hash,active) VALUES(1,1,'Toivo','toivo@example.test','x',1),(2,1,'Other','other@example.test','x',1);
        INSERT INTO delivery_jobs(public_reference,source,order_id,arranged_by_employee_id,partner_id,partner_user_id,partner_reference,customer_name,customer_mobile,address,area,fee_cents,fee_order_component_cents,fee_payer,partner_cod_due_cents,scheduled_date) VALUES
        ('DEL-1','hambelela',1,2,NULL,NULL,NULL,'A','012','Street','Town',9999,3500,'customer',0,CURRENT_DATE),
        ('TD-2','partner',NULL,NULL,1,1,'INV-17','B','012','Street','Town',4700,0,'partner',70000,CURRENT_DATE),
        ('DEL-3','hambelela',2,2,NULL,NULL,NULL,'C','012','Street','Town',5000,0,'customer',0,CURRENT_DATE)");
    $db->exec("INSERT INTO delivery_ledger(event_key,delivery_id,account,amount_cents,employee_id)
        VALUES ('historical-partial',3,'fee_received',2000,1)");
    $db->exec($migration);$db->exec($migration);
    $db->exec("CREATE TABLE delivery_cashbook_entry_state(entry_kind VARCHAR(20),entry_id BIGINT,revision INT,trashed TINYINT,effective_at DATETIME,note TEXT,updated_at DATETIME,updated_by INT,PRIMARY KEY(entry_kind,entry_id))");
    $db->exec("CREATE TABLE ops_cash_book_entries(id INT PRIMARY KEY,transaction_date DATETIME,description VARCHAR(190),cash_in DECIMAL(12,2),cash_out DECIMAL(12,2),status VARCHAR(30),archived_at DATETIME,recorded_by INT);
        INSERT INTO delivery_events(delivery_id,event_type,employee_id,metadata_json) VALUES(3,'arranged',2,JSON_OBJECT('shipping_verification',JSON_OBJECT('included_cents',0)))");
    $owner=['id'=>1,'role'=>'owner_admin','kind'=>'employee','active'=>true];
    $front=['id'=>2,'role'=>'front_desk_admin_employee','kind'=>'employee','active'=>true];
    $driver=['id'=>3,'role'=>'delivery_driver','kind'=>'employee','active'=>true];
    $w=new AccountingService($db);$r=new Cashbook($db);$day=(new DateTimeImmutable('now',new DateTimeZone('Africa/Windhoek')))->format('Y-m-d');
    $report=function()use($r,$day){return $r->sheet($day,$day,1,1);};
    $rows=$report()['fees'];
    ok(count($rows)===2 && $rows[0]['reference']==='WC-42' && (int)$rows[0]['fee']===3500 && $rows[1]['reference']==='INV-17' && (int)$rows[1]['fee']===4700,'arranged shop and partner orders show invoice/partner fee only');
    ok($r->pendingCount()===2 && (int)$report()['balance']['cash_in']===0,'pending fees do not enter the fund');
    $w->openingCash($front,uuid(),'100');
    denied(function()use($w,$owner){$w->openingCash($owner,uuid(),'100');},'opening float cannot be posted twice');
    $db->exec("INSERT INTO delivery_cashbook_receipts(delivery_id,order_reference,fee_snapshot_cents,amount_cents,note,employee_id,received_at,recorded_at)
        VALUES(1,'WC-42',3500,1500,'Previously confirmed',2,UTC_TIMESTAMP(),UTC_TIMESTAMP())");
    $body=['delivery_id'=>1,'remaining'=>2000,'received_date'=>$day,'note'=>'Driver handover'];
    $request=uuid();
    $first=$w->receiveFee($front,$request,$body);
    ok($first===$w->receiveFee($front,$request,$body) && $first['amount_cents']===2000 && $first['remaining']===0,'confirmation computes only the outstanding invoice fee and is idempotent');
    denied(function()use($w,$owner,$body){$w->receiveFee($owner,uuid(),$body);},'second cashier cannot confirm stale amount');
    $partnerPayment=['delivery_id'=>2,'remaining'=>4700,'received_date'=>$day];
    denied(function()use($w,$driver,$partnerPayment){$w->receiveFee($driver,uuid(),$partnerPayment);},'driver cannot confirm front desk cash');
    $w->receiveFee($front,uuid(),$partnerPayment);
    $expense=$w->expense($front,uuid(),['date'=>$day,'description'=>'Petrol for deliveries','category'=>'Fuel','amount'=>'12','paid'=>true],true);
    $db->exec("UPDATE delivery_jobs SET status='completed',delivered_at=UTC_TIMESTAMP(),completed_at=UTC_TIMESTAMP() WHERE id IN (1,2)");
    $s=$report();
    ok((int)$s['balance']['opening']===10000 && (int)$s['balance']['cash_in']===8200 && (int)$s['balance']['cash_out']===1200 && $s['delivered']===2 && !$s['fees'],'cash sheet and delivered count reconcile without product COD');
    ok((int)$s['balance']['prior']+$s['history'][0]['period_balance']===17000 && count($s['history'])===($day===Cashbook::FIRST_DAY?5:4),'time-ordered statement includes opening, receipts and petrol exactly once');
    ok((bool)array_filter($s['history'],static function($m){return $m['reference']==='INV-17'&&$m['full_name']==='Front'&&!empty($m['stamp']);}),'partner payment preserves order, recipient and timestamp');
    $expenseStamp=$db->query("SELECT paid_at FROM delivery_expenses WHERE id=".(int)$expense['id'])->fetchColumn();
    ok($s['history'][0]['stamp']===$expenseStamp,'expense time uses the same UTC clock as receipts even on a local-time database');
    $w->voidExpense($owner,uuid(),$expense['id'],'Synthetic correction');
    ok(((int)$report()['balance']['prior']+$report()['history'][0]['period_balance'])===18200,'expense reversal restores cash and preserves history');
    $tomorrow=(new DateTimeImmutable($day))->modify('+1 day')->format('Y-m-d');
    ok((int)$r->sheet($tomorrow,$tomorrow,1,1)['balance']['opening']===18200,'closing balance carries forward');
    $db->exec("UPDATE delivery_jobs SET fee_order_component_cents=5000 WHERE id=3");
    $db->exec("INSERT INTO delivery_receipts(delivery_id,collection_uuid,payment_method,order_goods_cents,delivery_fee_cents,collected_by_employee_id) VALUES(3,UUID(),'cash',9000,2000,3);
        INSERT INTO delivery_events(delivery_id,event_type,employee_id,metadata_json,created_at) VALUES
          (3,'cash_handover',2,JSON_OBJECT('receipt_id',1,'expected_cents',11000,'counted_cents',11000),'2026-11-30 22:01:00'),
          (3,'cash_handover',2,JSON_OBJECT('receipt_id',1,'expected_cents',11000,'counted_cents',11000),'2026-11-30 22:02:00')");
    ok(\Hambelela\Delivery\CashbookHistory::load($db)===1 && \Hambelela\Delivery\CashbookHistory::load($db)===0,'confirmed handover imports its fee only, once, with the historical receiver');
    denied(function()use($w,$front){$w->receiveFee($front,uuid(),['delivery_id'=>3,'remaining'=>3000,'received_date'=>'2026-12-03']);},'per-delivery confirmation cannot overlap the batch payout dates');
    $db->exec("UPDATE delivery_jobs SET scheduled_date='2026-12-03' WHERE id=3");
    ok(!$report()['fees'],'prior-day delivery stays outside confirmation queue and reminders');
    $db->exec("INSERT INTO ops_cash_book_entries VALUES
      (10,'2026-12-01 13:00','Deliveries for Monday',1700,520,'active',NULL,2),
      (11,'2026-12-02 12:45','Moses delivery for Tuesday',0,520,'active',NULL,2),
      (12,'2026-12-03 14:00','Moses delivery',1000,280,'active',NULL,2),
      (13,'2026-12-03 09:00','Moses delivery',185,0,'active',NULL,2),
      (14,'2026-12-03 16:00','Petrol for Moses delivery',0,100,'active',NULL,2),
      (15,'2026-12-04 08:00','Moses delivery',0,120,'active',NULL,2),
      (16,'2026-11-30 23:59','Moses delivery',0,60,'active',NULL,2),
      (17,'2026-12-03 14:00','Moses delivery',0,90,'active',UTC_TIMESTAMP(),2)");
    $history=$r->sheet('2026-12-01','2026-12-03',1,1);
    $payouts=array_filter($history['history'],static function($m){return (int)$m['kind']===4;});
    ok(count($payouts)===3 && array_sum(array_column($payouts,'amount'))===132000 && $payouts===array_filter($r->sheet('2026-12-01','2026-12-03',1,1)['history'],static function($m){return (int)$m['kind']===4;}),'historical delivery cash-out amounts appear as driver-fund inflows once per source');
    ok((bool)array_filter($payouts,static function($m){return $m['reference']==='Bookkeeping #10' && $m['stamp']==='2026-12-01 11:00:00' && $m['amount']==52000;}),'source reference, original date and fee-only amount are preserved');
    $db->exec("UPDATE delivery_jobs SET scheduled_date=CURRENT_DATE,fee_order_component_cents=0 WHERE id=3;
        DELETE FROM delivery_events WHERE delivery_id=3 AND event_type='arranged'");
    $j=$report()['fees'][0];
    ok($j['fee']==4000 && $j['customer_name']==='C','unspecified fee defaults to N$40 and the order includes the customer');
    $db->exec("INSERT INTO delivery_events(delivery_id,event_type,employee_id,metadata_json) VALUES(3,'arranged',2,JSON_OBJECT('order_dispatch',JSON_OBJECT('fee_snapshot_cents',5600)))");
    ok($report()['fees'][0]['fee']==5600,'the verified invoice fee overrides the default even on portals without shipping columns');
    $w->receiveFee($front,uuid(),['delivery_id'=>3,'remaining'=>3600,'received_date'=>$day,'amount'=>'9999']);
    ok(!$report()['fees'],'a client amount cannot override the server-calculated balance');
    $w->expense($front,uuid(),['date'=>'2026-12-01','effective_time'=>'2026-12-01T12:00','category'=>'Fuel','description'=>'Historical petrol','amount'=>'5','paid'=>true],true);
    $historic=$r->sheet('2026-12-01','2026-12-01',1,1)['history'];
    ok((bool)array_filter($historic,static function($m){return $m['stamp']==='2026-12-01 10:00:00' && $m['amount']==-500;}),'backdated petrol belongs to the correct statement date');
    denied(function(){Cashbook::effectiveTime('2026-11-30T23:59');},'expense dates before 1 December are rejected');
    $previous=$r->sheet('2026-12-02','2026-12-02',1,1)['balance'];
    $following=$r->sheet('2026-12-03','2026-12-03',1,1)['balance'];
    $out=['date'=>'2026-12-02','time'=>'','category'=>'Fuel','amount'=>'12.34','description'=>'Late entry','paid'=>true];
    $key=uuid();
    $saved=$w->expense($front,$key,$out,true);
    ok($saved===$w->expense($front,$key,$out,true),'date-only submission retries cannot double-charge the fund');
    $paidDay=$r->sheet('2026-12-02','2026-12-02',1,1);
    $rows=array_values(array_filter($paidDay['history'],static fn($m)=>$m['description']==='Late entry'));
    ok(count($rows)===1 && $rows[0]['stamp']==='2026-12-01 22:00:00' && $rows[0]['logged_at']>$rows[0]['stamp']
        && $rows[0]['full_name']==='Front','date-only expense uses the selected Namibia date and preserves actual capture time and recorder');
    ok((int)$paidDay['balance']['cash_out']===(int)$previous['cash_out']+1234
        && (int)$r->sheet('2026-12-03','2026-12-03',1,1)['balance']['opening']===(int)$following['opening']-1234,
        'backdated entry updates the correct day and next opening exactly once');
    $timed=$w->expense($front,uuid(),array_replace($out,['time'=>'00:25']),true);
    ok($db->query('SELECT paid_at FROM delivery_expenses WHERE id='.(int)$timed['id'])->fetchColumn()==='2026-12-01 22:25:00',
        'optional local time is preserved across the UTC date boundary');
    foreach([['date'=>'2026-11-30'],['date'=>''],['date'=>'2026-12-32'],['date'=>$tomorrow],['time'=>'25:30'],['effective_time'=>'2026-12-03T06:00']] as $bad){
        denied(fn()=>$w->expense($front,uuid(),array_replace($out,$bad),true),'invalid, future or inconsistent payment date rejected');
    }
    denied(fn()=>$w->expense($driver,uuid(),$out,true),'date-only entries still require front desk access');
    $access=new PartnerAccess($db);$access->install();
    $db->exec("
        INSERT INTO delivery_partner_access(user_id,role_key) VALUES(1,'partner_admin'),(2,'partner_admin')");
    $viewer=['kind'=>'partner','role'=>'partner_admin','active'=>true,'id'=>1,'partner_id'=>1];
    ok($access->isCashbookViewer($viewer)&&!$access->isCashbookViewer(array_replace($viewer,['id'=>2]))&&!DeliveryPolicy::can($viewer,'delivery_cashbook_manage'),'only the named partner can view and cannot write');
}finally{$db->exec('DROP DATABASE '.$name);}
