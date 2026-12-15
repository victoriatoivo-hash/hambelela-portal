<?php
declare(strict_types=1);

// No application bootstrap, remote connections, or real staff. Temporary tables
// shadow anything of the same name on this isolated test connection.
$root = $argv[1] ?? dirname(__DIR__);
define('BASE_URL', 'https://portal.test');
require $root.'/apps/operations/order-routing.php';
require $root.'/apps/operations/courier-payments.php';
function loadFunctions($file, $first, $next) {
    $s = file_get_contents($GLOBALS['root'].'/'.$file);
    $start = strpos($s, 'function '.$first.'(');
    $end = strpos($s, 'function '.$next.'(', $start);
    eval(substr($s, $start, $end-$start));
}
loadFunctions('apps/operations/operations.php','ops_normalize_fulfilment_mode','ops_nav');
loadFunctions('apps/operations/operations.php','ops_portal_paid_status','ops_apply_initial_portal_paid_confirmation');
loadFunctions('shared/notifications.php','notifications_courier_mode_sql','notifications_summary_for_current_user');
loadFunctions('shared/notifications.php','notifications_claim_task_delivery','notifications_payload_for_current_user');
function check($v, $why) { if (!$v) throw new RuntimeException($why); }
function ops_activity_log(...$args){}
function ops_ensure_order_payment_schema(){return true;}
function notifications_schema_ready(){return true;}
function notifications_current_employee_id(){return $GLOBALS['actor'];}
function user_has_role(...$roles){return in_array($GLOBALS['role'], $roles, true);}
function db(){return $GLOBALS['pdo'];}
function ops_rows($sql,$values) {$s=db()->prepare($sql);$s->execute($values);return $s->fetchAll(PDO::FETCH_ASSOC);}
function ops_row($sql,$values) {return ops_rows($sql,$values)[0] ?? null;}

foreach ([
    ['flat_rate',2,'NamPost Courier — FREE','courier'],
    ['flat_rate',2,'Delivery','courier'],
    ['flat_rate',3,'Courier Hardap (delivery quoted separately)','courier'],
    ['flat_rate',4,'Delivery — FREE','delivery'],
    ['flat_rate',4,'','delivery'],
    ['local_pickup',5,'Pickup — FREE','collection'],
    ['flat_rate',6,'Elisenheim — FREE','delivery'],
    ['flat_rate',8,'Finkenstein Estate — FREE','delivery'],
    ['flat_rate:11',0,'I will arrange my own courier','courier'],
    ['free_shipping',0,'Pickup','collection'],
    ['free_shipping',0,'Free delivery','delivery'],
    ['flat_rate',0,'Free courier','courier'],
] as [$method,$instance,$title,$expected]) {
    foreach (['0.00','85.00'] as $amount) {
        $order=['shipping_lines'=>[[],['method_id'=>$method,'instance_id'=>$instance,'method_title'=>$title,'total'=>$amount]]];
        check(ops_pos_fulfilment_from_order($order)['mode']===$expected, $method.' '.$title);
    }
}
foreach (['KH'=>'delivery','ER'=>'courier'] as $state=>$mode) {
    $web=['created_via'=>'checkout','shipping'=>['country'=>'NA','state'=>$state,'address_1'=>'Test'],'total'=>'1500.00','shipping_total'=>'0'];
    check(ops_checkout_mode($web)[0]===$mode,'omitted free rate');
    $web['shipping_lines']=[['method_id'=>'free_shipping','method_title'=>'Free shipping']];
    check(ops_checkout_mode($web)[0]===$mode,'generic free rate');
    $web['shipping_lines']=[['method_id'=>'local_pickup','method_title'=>'Pickup']];
    check(ops_checkout_mode($web)[0]==='collection','pickup protected');
}
check(ops_checkout_mode(['billing'=>['state'=>'ER'],'total'=>2000])[0]==='collection','no shipping evidence');
check(ops_checkout_mode(['meta_data'=>[['key'=>'_hpos_fulfilment_mode','value'=>'courier']]])[0]==='courier','POS');

$pdo=new PDO('mysql:host=localhost;dbname=courier_test;charset=utf8mb4','root',getenv('TEST_MYSQL_PASSWORD') ?: '',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES=>false]);
foreach ([
    'ops_orders (id INT PRIMARY KEY, order_number VARCHAR(64),customer_name VARCHAR(60),order_type VARCHAR(30),fulfilment_mode VARCHAR(30),
     status VARCHAR(30) DEFAULT "new_order",payment_status VARCHAR(20) DEFAULT "unpaid",portal_paid_confirmed INT DEFAULT 0,
     portal_paid_decided_at DATETIME,portal_paid_decided_by_employee_id INT,portal_paid_source VARCHAR(60),updated_at DATETIME,created_at DATE DEFAULT "2023-04-02",
     payment_source VARCHAR(30), payment_version VARCHAR(150), notes TEXT, payment_method VARCHAR(100),payment_updated_at DATETIME,payment_updated_by_employee_id INT)',
    'ops_roles (id INT PRIMARY KEY,role_key VARCHAR(40))',
    'ops_employees (id INT PRIMARY KEY, role_id INT, status VARCHAR(20))',
    'notifications (id INT AUTO_INCREMENT PRIMARY KEY,title VARCHAR(190),message TEXT,module VARCHAR(60),related_type VARCHAR(80),related_id INT,priority VARCHAR(20),action_link VARCHAR(255),created_by INT)',
    'notification_recipients (notification_id INT,employee_id INT,delivered_at DATETIME,cleared_at DATETIME,read_at DATETIME, UNIQUE(notification_id,employee_id))',
    'order_payment_allocations (id INT AUTO_INCREMENT PRIMARY KEY,order_id INT,payment_method VARCHAR(80),amount_cents INT,transaction_reference VARCHAR(60),source VARCHAR(40),source_version VARCHAR(150))',
    'order_payment_allocation_audit (order_id INT,previous_allocations_json TEXT,new_allocations_json TEXT,changed_by_employee_id INT,source VARCHAR(30))'
] as $table) $pdo->exec("CREATE TEMPORARY TABLE $table ENGINE=InnoDB");
$pdo->exec("INSERT INTO ops_roles VALUES(1,'packer'),(2,'packer_production_staff'),(3,'owner_admin'),(4,'front_desk_admin')");
$pdo->exec("INSERT INTO ops_employees VALUES(1,1,'active'),(2,2,'active'),(3,3,'active'),(4,4,'active'),(5,1,'inactive')");
for ($i=1;$i<=14;$i++) {
    $mode = [2=>'delivery',3=>'collection',4=>'hardap_courier'][$i] ?? 'courier';
    $pdo->exec("INSERT INTO ops_orders (id,order_number,customer_name,order_type,fulfilment_mode) VALUES ($i,'WEB-650$i','Sample','delivery','$mode')");
}
foreach (['orders-board-action','sync-orders'] as $path) {
    $source=file_get_contents($root.'/apps/operations/'.$path.'.php');
    check(preg_match('/"((?:fulfilment_mode = CASE)[^"]+)"/',$source,$match)===1,'mode assignment');
    $pdo->exec("UPDATE ops_orders SET order_type='delivery', fulfilment_mode=IF(id=13,'collection','delivery') WHERE id IN (13,14)");
    $pdo->exec("INSERT INTO ops_orders(id,order_type) VALUES (13,'courier'),(14,'courier')
        ON DUPLICATE KEY UPDATE {$match[1]} order_type=VALUES(order_type)");
    check($pdo->query('SELECT GROUP_CONCAT(fulfilment_mode ORDER BY id) FROM ops_orders WHERE id IN (13,14)')->fetchColumn()==='collection,courier','protect staff corrections');
}
$actor=1;$role='packer';
function paid($id,$value=true){ops_set_portal_paid_confirmation($id,$value,'manual_orders_board',4);}
function countN(){return (int)db()->query("SELECT COUNT(*) FROM notifications")->fetchColumn();}
paid(1); paid(1); paid(2); paid(3);
check(countN()===1,'single saved twice or non-courier');
check($pdo->query('SELECT GROUP_CONCAT(employee_id ORDER BY employee_id) FROM notification_recipients')->fetchColumn()==='1,2','active packers only');
$pending=notifications_courier_payments(1);
check(count($pending)===1 && strpos($pending[0]['action_link'],'courier_order=WEB-6501')!==false,'old order deep link');
check(notifications_claim_task_delivery(1) && !notifications_claim_task_delivery(1),'two tabs');
check(!notifications_courier_payments(1) && count(notifications_courier_payments(2))===1,'recipient isolation');
$role='owner_admin';check(!notifications_courier_payments(2),'role scope');$role='packer';
paid(1,false);check(!notifications_courier_payments(2),'reversed');
paid(1);check(countN()===2,'reconfirmed');
$bulk=static function(){return db()->exec("UPDATE ops_orders SET portal_paid_confirmed=1,portal_paid_source='manual_orders_board_bulk' WHERE id<=10");};
ops_write_courier_payments(range(1,10),$bulk);
ops_write_courier_payments(range(1,10),$bulk);
check(count(notifications_courier_payments(1))===8 && countN()===9,'bulk over five');
try {
    ops_write_courier_payments([11],function(){paid(11);throw new LogicException('rollback');});
} catch (LogicException $e) {}
check(countN()===9 && (int)$pdo->query('SELECT portal_paid_confirmed FROM ops_orders WHERE id=11')->fetchColumn()===0,'atomic rollback');
check($pdo->query("SELECT COUNT(*) FROM ops_orders WHERE payment_status <> 'unpaid'")->fetchColumn()==0,'manual never changes settlement');
if (file_exists($root.'/apps/operations/orders-gateway-sync.php')) {
    require $root.'/apps/operations/orders-gateway-sync.php';
    $sync=function($order){ops_write_courier_payments([12],function() use($order){ops_sync_dpo_payment(12,$order);});};
    $order=['status'=>'failed','payment_method'=>'dpo','total'=>'1500','date_modified'=>'2026-11-20T01:00:00'];
    $sync($order);check(countN()===9,'failed gateway');
    paid(12);$sync($order);check(countN()===10 && count(notifications_courier_payments(1))===9,'gateway replay');
    paid(12,false);
    $order['date_modified']='2026-11-21T01:00:00';$order['status']='processing';$order['date_paid']='2026-11-21';
    $sync($order);$sync($order);check(countN()===11,'verified payment once');
}
echo "Courier routing, confirmation, rollback, recipient and claim tests passed.\n";
