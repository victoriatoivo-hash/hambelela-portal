<?php
// Installed temporarily by the release runner with a unique token and a fixed expiry.
if ($_SERVER['REQUEST_METHOD']!=='POST' || time()>filemtime(__FILE__)+720 || !hash_equals('__DIGEST__',hash('sha256',$_POST['credential']??''))) {http_response_code(403);exit;}
ini_set('display_errors','0');
header('Cache-Control: no-store');
header('Content-Type: application/json');
function report($rows){echo json_encode($rows,JSON_THROW_ON_ERROR);exit;}
try{
  if ($_POST['mode']==='audience') {
    require __DIR__.'/apps/hr-portal/config.php';
    $db=db();
    $recipients=$db->query("SELECT count(*) eligible, sum(lower(trim(e.first_name))='moses') flagged FROM employees e WHERE e.status='active'
      AND EXISTS (SELECT 1 FROM users u WHERE u.employee_id=e.id AND u.role='employee' AND u.active=1)")->fetch(PDO::FETCH_ASSOC);
    $recipients['eligibleIds']=array_map('intval',$db->query("SELECT e.id FROM employees e WHERE e.status='active'
      AND EXISTS (SELECT 1 FROM users u WHERE u.employee_id=e.id AND u.role='employee' AND u.active=1) ORDER BY e.id")->fetchAll(PDO::FETCH_COLUMN));
    $admin=$db->query("SELECT count(*) FROM users WHERE active=1 AND role='admin'")->fetchColumn();
    $quizzes=$db->query("SELECT n.id,n.publish_at,COUNT(r.employee_id) recipients,
      SUM(r.completed_at IS NOT NULL OR r.attempts<>'[]') started, JSON_LENGTH(n.content,'$.questions') questions,
      n.title LIKE '%2026%' OR n.title LIKE '%year%' OR n.title LIKE '%look back%' candidate
      FROM hr_board_notices n LEFT JOIN hr_board_recipients r ON n.id=r.notice_id
      WHERE n.withdrawn_at IS NULL AND n.kind='Quiz' GROUP BY n.id ORDER BY n.id DESC LIMIT 25")->fetchAll(PDO::FETCH_ASSOC);
    report(compact('recipients','admin','quizzes'));
  }
  require __DIR__.'/shared/database.php';
  require __DIR__.'/shared/woocommerce.php';
  $db=db();
  $ids=[1119,20568,3944];
  $from='2026-01-01 00:00:00';
  $to='2026-12-16 07:30:00';
  if ($_POST['mode']==='portal') {
    $products=$db->query("SELECT i.woo_product_id,LEFT(i.product_name,90) product,COUNT(DISTINCT o.id) cnt
      FROM ops_orders o JOIN ops_order_items i ON o.id=i.order_id
      WHERE o.created_at BETWEEN '$from' AND '$to' AND (i.woo_product_id IN (1119,20568,3944)
      OR (i.product_name REGEXP 'african black|kojic|turmeric' AND i.product_name LIKE '%soap%')) GROUP BY 1,2 LIMIT 55")->fetchAll(PDO::FETCH_NUM);
    $sales=$db->query("SELECT DATE_FORMAT(created_at,'%Y-%m'),COUNT(*),SUM(woo_order_id IS NULL),SUM(payment_status='paid') FROM ops_orders
      WHERE created_at BETWEEN '$from' AND '$to' GROUP BY 1")->fetchAll(PDO::FETCH_NUM);
    $tables=$db->query("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name REGEXP 'sales|_orders$|_order_items$'")->fetchAll(PDO::FETCH_COLUMN);
    $other=$db->query("SELECT i.woo_product_id, COUNT(DISTINCT o.id),COUNT(DISTINCT CASE WHEN LOWER(o.customer_contact) NOT LIKE '%walk%' THEN NULLIF(TRIM(o.customer_contact),'') END)
      FROM ops_orders o JOIN ops_order_items i ON o.id=i.order_id WHERE o.created_at BETWEEN '$from' AND '$to'
      AND (i.woo_product_id IN (1119,20568,3944) OR (i.product_name REGEXP 'african black|kojic|turmeric' AND i.product_name LIKE '%soap%'))
      AND (o.woo_order_id IS NULL OR o.woo_order_id=0) AND o.payment_status='paid'
      AND o.status NOT IN ('cancelled','canceled','failed','refunded','error_logged') GROUP BY 1")->fetchAll(PDO::FETCH_NUM);
    report(compact('products','sales','tables','other'));
  }
  $product=(int)$_POST['product'];$page=(int)$_POST['page'];
  if (!in_array($product,$ids,true)||$page<1||$page>80) exit;
  $batch=wc_get('orders',['product'=>$product,'after'=>'2025-12-31T23:59:59','before'=>'2026-12-16T07:30:00','per_page'=>100,
    'orderby'=>'id','order'=>'asc','page'=>$page,'_fields'=>'id,date_created,date_paid,status,refunds,customer_id,billing,created_via,meta_data,line_items,total'],30);
  $manual=[];
  if($page===1 && $product!==20568){
    $ids=$db->prepare("SELECT DISTINCT o.woo_order_id FROM ops_orders o JOIN ops_order_items i ON o.id=i.order_id WHERE o.created_at BETWEEN ? AND ?
      AND i.woo_product_id=0 AND lower(i.product_name) LIKE ? AND o.woo_order_id>0");
    $ids->execute([$from,$to,$product===1119?'african black%soap%':'turmeric%soap%']);
    $manual=array_map('intval',$ids->fetchAll(PDO::FETCH_COLUMN));
    if($manual) {
      $extra=wc_get('orders',['include'=>implode(',',$manual),'per_page'=>100,'after'=>'2025-12-31T23:59:59','before'=>'2026-12-16T07:30:00',
        '_fields'=>'id,date_created,date_paid,status,refunds,customer_id,billing,created_via,meta_data,line_items,total'],30);
      if(count($extra)!==count($manual)) throw new Exception('incomplete');
      $batch=array_merge($batch,$extra);
    }
  }
  $hash=function($v){return $v?substr(hash_hmac('sha256',(string)$v,$_POST['credential']),0,32):'';};
  $orders=[];
  foreach($batch as $o) {
    if(!isset($o['id'],$o['status'],$o['billing'],$o['line_items'])) throw new Exception('incomplete');
    $b=$o['billing'];$meta=array_column($o['meta_data']??[],'value','key');
    $source=!empty($meta['_hpos_sale'])?'pos':($o['created_via']??'other');
    $phone=preg_replace('/[^0-9]/','',$b['phone']??'');
    $phone=preg_replace('/^(00264|264|0)(?=\d{8,9}$)/','',$phone);
    $email=strtolower(trim($b['email']??''));
    $name=strtolower(trim(($b['first_name']??'').' '.($b['last_name']??'')));
    $walk=(bool)preg_match('/walk[ -]?in|cash customer|generic customer|showgrounds/',$name.' '.$email.' '.($b['phone']??''));
    $match=in_array((int)$o['id'],$manual,true);foreach($o['line_items'] as $item)if((int)$item['product_id']===$product&&$item['quantity']>0)$match=true;
    $orders[]=[$hash($o['id']),$source,$o['status'],!empty($o['date_paid'])&&$o['date_paid']<'2026-12-16T07:30:00',!empty($o['refunds']),$match,
       $walk,$hash($o['customer_id']??0),$hash(strlen($phone)>=8?$phone:''),$hash(strpos($email,'@')!==false?$email:''),substr($o['date_created'],0,7)];
  }
  report($orders);
}catch(Throwable $e){report(['error'=>get_class($e),'code'=>$e->getCode(),'line'=>$e->getLine()]);}
