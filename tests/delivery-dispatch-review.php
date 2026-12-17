<?php
declare(strict_types=1);
// Disposable CI database only. Never uses application configuration or live credentials.
if(PHP_SAPI!=='cli'||getenv('DELIVERY_TEST_DB')!=='delivery_review_test')exit(1);
define('BASE_PATH',dirname(__DIR__));
require_once BASE_PATH.'/shared/delivery/CoreApi.php';
require_once BASE_PATH.'/shared/delivery/DriverAssignments.php';
require_once BASE_PATH.'/shared/delivery/OrderDeliveryTracking.php';
use Hambelela\Delivery\{CoreApi,OrderDispatchReview,OrderDispatchBalance,DeliveryCustody,EmployeeDriverSession,OrderDeliveryTracking,DriverAssignments,OrderBalanceAdapter};
$host=getenv('TEST_MYSQL_PASSWORD')?'127.0.0.1':'localhost';
$db=new PDO('mysql:host='.$host.';dbname=delivery_review_test;charset=utf8mb4','root',getenv('TEST_MYSQL_PASSWORD')?:'',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if($db->query('SHOW TABLES')->fetchColumn())throw new RuntimeException('Requires empty disposable database');
$db->exec("CREATE TABLE ops_roles(id INT PRIMARY KEY,role_key VARCHAR(80)); CREATE TABLE ops_employees(id INT PRIMARY KEY,role_id INT,status VARCHAR(30),full_name VARCHAR(100)); CREATE TABLE ops_permissions(id INT PRIMARY KEY,permission_key VARCHAR(100));
CREATE TABLE ops_orders(id INT PRIMARY KEY,order_number VARCHAR(80),status VARCHAR(30),payment_status VARCHAR(30),payment_method VARCHAR(30),total_amount DECIMAL(12,2),deleted_at DATETIME NULL,archived_at DATETIME NULL,refund_total DECIMAL(12,2) DEFAULT 0,portal_paid_confirmed INT DEFAULT 0,woo_order_id INT,fulfilment_mode VARCHAR(30),customer_name VARCHAR(80),customer_contact VARCHAR(30),payment_source VARCHAR(30),payment_version VARCHAR(40),payment_updated_at DATETIME,payment_updated_by_employee_id INT,updated_at DATETIME);
CREATE TABLE ops_order_items(id INT PRIMARY KEY,order_id INT,product_name VARCHAR(100),quantity INT);
CREATE TABLE order_payment_allocations(id INT PRIMARY KEY AUTO_INCREMENT,source_version VARCHAR(80),updated_by_employee_id INT,order_id INT,amount_cents INT,payment_method VARCHAR(30),source VARCHAR(30),transaction_reference VARCHAR(100));
CREATE TABLE order_payment_allocation_audit(order_id INT,previous_allocations_json TEXT,new_allocations_json TEXT,changed_by_employee_id INT,source VARCHAR(50));
CREATE TABLE ops_security_events(id INT AUTO_INCREMENT PRIMARY KEY,event_type VARCHAR(80),employee_id INT,metadata_json TEXT);
CREATE TABLE notifications(created_at DATETIME,id INT AUTO_INCREMENT PRIMARY KEY,title TEXT,message TEXT,module VARCHAR(40),related_type VARCHAR(40),related_id INT,priority VARCHAR(30),deduplication_key VARCHAR(190) UNIQUE,action_link TEXT);
CREATE TABLE notification_recipients(read_at DATETIME,notification_id INT,employee_id INT,PRIMARY KEY(notification_id,employee_id));");
$db->exec(file_get_contents(BASE_PATH.'/database/delivery/001-delivery-proposed.sql'));
$db->exec("INSERT INTO ops_roles VALUES(1,'owner_admin'),(2,'delivery_driver'); INSERT INTO ops_employees VALUES(1,1,'active','Synthetic Owner'),(2,2,'active','Synthetic Driver'),(3,2,'active','Other Driver'); INSERT INTO delivery_driver_profiles VALUES(2,1,1,UTC_TIMESTAMP()),(3,1,1,UTC_TIMESTAMP());");
function ok($v,$label){if(!$v)throw new RuntimeException($label);echo "PASS $label\n";}
function uuid(){return sprintf('%08x-aaaa-4aaa-8aaa-%012x',random_int(1,0x7fffffff),random_int(1,0x7fffffff));}
function blocks(callable $action,string $part){
    try{$action();}catch(DomainException $e){
        if(stripos($e->getMessage(),$part)===false)throw $e;
        ok(true,'Blocked: '.$part);return;
    }
    throw new RuntimeException('Expected rejection: '.$part);
}
$front=['kind'=>'employee','id'=>1,'role'=>'front_desk_admin_employee','active'=>true];
$driver=EmployeeDriverSession::actor($db,2);
$db->exec("INSERT INTO ops_orders(id,order_number,status,payment_status,payment_method,total_amount,woo_order_id,fulfilment_mode,customer_name,customer_contact,payment_source)
 VALUES(1,'SAMPLE','packed','paid','EFT',140,101,'delivery','Sample','0810000000','pos');
 INSERT INTO ops_order_items VALUES(1,1,'Soap',1);
 INSERT INTO order_payment_allocations(order_id,amount_cents,payment_method,source) VALUES(1,14000,'eft','pos');");
$remote=['id'=>101,'currency'=>'NAD','status'=>'processing','refunds'=>[],'total'=>'140.00','shipping_total'=>'40.00','shipping_tax'=>'0.00',
    'shipping_lines'=>[['total'=>'40.00','total_tax'=>'0.00']],'shipping'=>['address_1'=>'123 Example Road','city'=>'Windhoek']];
$core=new CoreApi($db,['cash'=>'Cash','eft'=>'EFT'],static function($path)use(&$remote,$db){
    if($db->inTransaction()||$path!=='orders/101')throw new RuntimeException('Incorrect Woo call');
    return $remote;
});
$quote=$core->command($front,['action'=>'quote','order'=>1,'source_order'=>true]);
$date=(new DateTimeImmutable('today',new DateTimeZone('Africa/Windhoek')))->format('Y-m-d');
$job=$core->command($front,['action'=>'arrange','order'=>1,'driver'=>2,'date'=>$date,'uuid'=>uuid(),'source_order'=>true,
    'tracking_version'=>1,'board_terms'=>'verified','verification'=>$quote['verification'],'notes'=>"Knock twice\nKeep dry"]);
$id=(int)$job['id'];
$send=fn($actor,$action,$params=[])=>$core->command($actor,$params+['action'=>$action,'id'=>$id,'uuid'=>uuid()]);
$job=fn()=>$db->query('SELECT * FROM delivery_jobs WHERE id='.$id)->fetch();
$preview=static function()use($db,$job,$front){
    $o=$db->query('SELECT * FROM ops_orders WHERE id=1')->fetch();
    return OrderDispatchReview::preview($db,$front,$job(),$o,OrderDispatchReview::items($db,1),OrderDispatchBalance::read($db,$o,4000));
};
$send($driver,'accept');
$accept=DeliveryCustody::read($db,$job())['acceptance']['id'];
$handover=fn()=>$send($front,'parcel_collected',['driver'=>2,'confirmed'=>true,'acceptance_event_id'=>$accept]);
ok($preview()===null,'Original total does not require review');
$db->exec("UPDATE ops_orders SET total_amount=190,payment_status='partial' WHERE id=1; INSERT INTO ops_order_items VALUES(2,1,'Tea',1);");
blocks($handover,'order total changed');
$review=$preview();
ok($review['previous_total_cents']===14000&&$review['paid_cents']===14000&&$review['collect_cents']===5000,'Only the added amount is due');
$approve=fn($r)=>$send($front,'review_order_total',['verification'=>$r['verification']]);
blocks(fn()=>$send($driver,'review_order_total',$review),'Ask Front Desk');
blocks(fn()=>$send(array_replace($front,['role'=>'marketing_sales']),'review_order_total',$review),'Ask Front Desk');
blocks(fn()=>$approve($review),'totals differ');
$remote['total']='190.00';
$remote['shipping_total']=$remote['shipping_lines'][0]['total']='20.00';
blocks(fn()=>$approve($review),'delivery fee also changed');
$remote['shipping_total']=$remote['shipping_lines'][0]['total']='40.00';
$remote['refunds']=[['id'=>123]];
blocks(fn()=>$approve($review),'Refunded');
$remote['refunds']=[];
$db->exec("UPDATE ops_orders SET status='cancelled'");
blocks(fn()=>$approve($review),'cancelled');
$db->exec("UPDATE ops_orders SET status='packed',total_amount=125");
blocks($preview,'recorded payment');
$db->exec("UPDATE ops_orders SET total_amount=190");
$db->exec("UPDATE ops_order_items SET product_name='Tea bags' WHERE id=2");
blocks(fn()=>$approve($review),'changed again');
$review=$preview();
$remote['total']='200.00';
$db->exec('UPDATE ops_orders SET total_amount=200 WHERE id=1');
blocks(fn()=>$approve($review),'changed again');
ok((int)$db->query('SELECT count(*) FROM delivery_receipts')->fetchColumn()===0&&$job()['version']==1,'Blocked review leaves job and receipts intact');
$params=['verification'=>$preview()['verification'],'uuid'=>uuid(),'total_cents'=>1,'paid_cents'=>1];
$result=$send($front,'review_order_total',$params);
ok($result['expected_cents']===6000&&$send($front,'review_order_total',$params)===$result,'Server amounts win and retries are idempotent');
ok($preview()===null&&$job()['version']==2&&$job()['order_due_snapshot_cents']==2000&&$job()['fee_payer']==='customer','Updated goods and delivery split');
ok(strpos($job()['notes'],"Tea bags\nPayment: Collect")!==false&&strpos($job()['notes'],"Knock twice\nKeep dry")!==false,'Contents refreshed and driver instructions retained');
$read=(new OrderDeliveryTracking($db))->enrich($job());
ok($read['acceptance']['id']===$accept&&!$read['handover']&&$read['payment_arrangement']==='cod'&&$read['arrangement']['data']['order_dispatch']['total_cents']===14000,'Original arrangement and acceptance retained, no automatic handover');
$assignment=fn()=>DriverAssignments::find(DriverAssignments::read($db,2,null,$id),$id);
ok($assignment()['codAmountDueNad']==60,'Driver sees only correct outstanding balance');
blocks(fn()=>$send($driver,'start',['parcels_received'=>true]),'handover first');
$db->exec('UPDATE ops_orders SET total_amount=210 WHERE id=1');
$remote['total']='210.00';
blocks($handover,'order total changed');
ok($preview()['previous_total_cents']===20000,'Subsequent change starts from last approved total');
$approve($preview());
$pickup=$handover();
ok($pickup['expected_cents']===7000&&isset($pickup['front_cod_due_utc'])&&$assignment()['action']==='start','Handover enables driver start, with COD follow-up');
$db->exec('UPDATE ops_orders SET total_amount=220');
$remote['total']='220.00';
blocks(fn()=>$approve($review),'handover has already');
blocks(fn()=>$send($driver,'start',['parcels_received'=>true]),'changed after assignment');
$db->exec('UPDATE ops_orders SET total_amount=210');
$remote['total']='210.00';
$started=$send($driver,'start',['parcels_received'=>true]);
ok($started['status']==='out_for_delivery'&&$assignment()['stage']==='on_route','Driver confirms collection and goes out for delivery');
blocks(fn()=>$send($driver,'collect',['goods'=>'31','fee'=>'40','method'=>'cash']),'exceeds');
$receipt=$send($driver,'collect',['goods'=>'30','fee'=>'40','method'=>'cash']);
ok($receipt['amount_cents']===7000,'Cash collection uses only remaining balance');
$send($front,'cash_handover',['receipt'=>$receipt['receipt_id'],'amount'=>'70']);
$send($front,'reconcile',['receipt'=>$receipt['receipt_id']]);
ok(array_sum((new OrderBalanceAdapter())->read($db,$job()))===0&&$db->query('SELECT SUM(amount_cents) FROM order_payment_allocations')->fetchColumn()==21000,'Reconciled exactly once without duplicating the fee');
