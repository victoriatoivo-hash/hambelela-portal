<?php
declare(strict_types=1);
require_once __DIR__.'/bootstrap.php';
require_role('owner_admin');
require_once __DIR__.'/tracking-store.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
$user=current_user();
$owner=(int)$user['id'];

function planner_paid(array $i,?array $order,?array $tracker): array {
    $sum=$order?mt_row("SELECT COALESCE(SUM(amount),0) amount,COALESCE(SUM(CASE WHEN component='products' THEN amount ELSE 0 END),0) goods FROM miv_shipping_payments WHERE order_id=?",[$order['id']]):null;
    $ledger=(int)round(100*(float)($sum['amount']??0));
    $anchor=mt_table('miv_planner_receipt_log')?mt_row('SELECT prior_verified FROM miv_planner_receipt_log WHERE invoice_id=? ORDER BY rowid DESC LIMIT 1',[$i['id']]):null;
    $offset=max((int)($anchor['prior_verified']??0),(int)($tracker['paid_cents']??0)-$ledger,0);
    return ['paid'=>$ledger+$offset,'goods'=>(int)round(100*(float)($sum['goods']??0)),'offset'=>$offset];
}
function planner_order(array $i): ?array {
    return mt_row('SELECT * FROM miv_shipping_orders WHERE quote_reference=? AND created_by=?',[$i['source_reference']?:$i['number'],$i['owner']]);
}
function planner_receipt(array $in,array $user): void {
    $id=(int)($in['invoice_id']??0);
    $i=mt_invoice($id,(int)$user['id']);
    if(!$i)throw new InvalidArgumentException('Invoice not found.');
    $key=$in['request_id']??'';
    if(!is_string($key)||!preg_match('/^[a-zA-Z0-9_-]{16,100}$/D',$key))throw new InvalidArgumentException('Invalid receipt request.');
    $when=$in['when']??'';$day=mt_date(substr($when,0,10));$clock=mt_clock($day,substr($when,11));
    if(!$clock||$when!==$day.'T'.$clock)throw new InvalidArgumentException('Enter the time payment was received.');
    $amount=$in['amount']??null;$note=mt_text($in['reference']??'',100);
    if(!is_int($amount)||$amount<=0||$note==='')throw new InvalidArgumentException('Enter the received amount and payment reference.');
    $seen=mt_row('SELECT * FROM miv_planner_receipt_log WHERE request_id=?',[$key]);
    if($seen){
        if((int)$seen['invoice_id']!==$id||(int)$seen['cents']!==$amount||$seen['occurred']!==$when||$seen['reference']!==$note)throw new InvalidArgumentException('Receipt request changed. Reload the invoice.');
        return;
    }
    $order=planner_order($i);$tracker=mt_tracker($id);$balance=planner_paid($i,$order,$tracker);
    if(($in['revision']??null)!==($i['revision']??0)||($in['expected_paid']??null)!==$balance['paid'])throw new InvalidArgumentException('The balance changed. Reload the invoice before recording payment.');
    if($amount>$i['total_cents']-$balance['paid'])throw new InvalidArgumentException('Enter an amount within the invoice balance.');
    $ref=$i['source_reference']?:$i['number'];
    if(!$order){
        $quote=['quoteType'=>$i['service_type']??($i['products_cents']?'goods_delivery':'delivery_only'),'reference'=>$ref,'customer'=>$i['customer'],'items'=>$i['items']];
        mt_exec("INSERT INTO miv_shipping_orders(quote_reference,customer_name,phone,products_total,shipping_total,total_amount,total_weight,payment_plan,order_stage,quote_json,created_by,created_by_name) VALUES(?,?,?,?,?,?,?,'full','awaiting_payment',?,?,?)",[$ref,$i['customer'],$i['phone']??'',$i['products_cents']/100,($i['total_cents']-$i['products_cents'])/100,$i['total_cents']/100,$i['weight'],json_encode($quote,JSON_THROW_ON_ERROR),$i['owner'],$user['name']]);
        $order=planner_order($i);
    }
    $goods=min($amount,max(0,$i['products_cents']-$balance['goods']-$balance['offset']));
    foreach(['products'=>$goods,'shipping'=>$amount-$goods] as $component=>$part){
        if($part)mt_exec('INSERT INTO miv_shipping_payments(order_id,component,amount,paid_at,note,created_by,created_by_name,request_id) VALUES(?,?,?,?,?,?,?,?)',[$order['id'],$component,$part/100,$day,$note,$i['owner'],$user['name'],$key]);
    }
    mt_exec('INSERT INTO miv_planner_receipt_log(request_id,invoice_id,cents,occurred,reference,prior_verified,recorded) VALUES(?,?,?,?,?,?,?)',[$key,$id,$amount,$when,$note,$balance['offset'],mt_now()]);
    if(!$tracker){
        mt_exec('INSERT INTO miv_tracking(invoice_id,owner_id,secret,updated) VALUES(?,?,?,?)',[$id,$i['owner'],bin2hex(random_bytes(32)),mt_now()]);
        mt_exec("INSERT INTO miv_tracking_parcels(invoice_id,label,stage,updated) VALUES(?,'Parcel 1','awaiting',?)",[$id,mt_now()]);
    }
    if($amount+$balance['paid']===$i['total_cents']){
        $last=mt_row('SELECT MAX(paid_at) day FROM miv_shipping_payments WHERE order_id=?',[$order['id']]);
        $paidOn=max($day,substr($last['day'],0,10),$tracker['paid_on']??'');
        mt_exec('UPDATE miv_tracking SET paid_on=?,paid_cents=?,version=version+1,updated=? WHERE invoice_id=?',[$paidOn,$i['total_cents'],mt_now(),$id]);
        mt_exec('INSERT INTO miv_tracking_payments(invoice_id,paid_on,cents,note,updated) VALUES(?,?,?,?,?)',[$id,$paidOn,$i['total_cents'],$note,mt_now()]);
        mt_exec("UPDATE miv_tracking_parcels SET stage='paid',version=version+1,updated=? WHERE invoice_id=? AND stage='awaiting'",[mt_now(),$id]);
        mt_exec("UPDATE miv_shipping_orders SET order_stage='paid',updated_at=CURRENT_TIMESTAMP WHERE id=? AND order_stage IN ('accepted','awaiting_payment','awaiting_product_payment','products_paid','awaiting_shipping_payment')",[$order['id']]);
    }
}
try {
    if($_SERVER['REQUEST_METHOD']==='POST'){
        if(!hash_equals(csrf(),(string)($_SERVER['HTTP_X_MIV_CSRF']??''))){http_response_code(403);throw new InvalidArgumentException('Refresh the page before saving.');}
        $in=json_decode(file_get_contents('php://input'),true,64,JSON_THROW_ON_ERROR);
        mt_schema();
        db()->exec('CREATE TABLE IF NOT EXISTS miv_planner_receipt_log(request_id TEXT PRIMARY KEY,invoice_id INTEGER NOT NULL,cents INTEGER NOT NULL,occurred TEXT NOT NULL,reference TEXT NOT NULL,prior_verified INTEGER NOT NULL,recorded TEXT NOT NULL); CREATE INDEX IF NOT EXISTS miv_planner_receipt_invoice ON miv_planner_receipt_log(invoice_id)');
        mt_tx(fn()=>planner_receipt($in,$user));
        echo '{"ok":true}';exit;
    }
    db()->beginTransaction();
    $state=[];$orders=mt_rows('SELECT quote_reference,quote_json FROM miv_shipping_orders WHERE created_by=?',[$owner]);
    foreach(mt_table('miv_invoices')?mt_rows('SELECT id FROM miv_invoices WHERE owner_id=? ORDER BY id DESC',[$owner]):[] as $row){
        $i=mt_invoice((int)$row['id'],$owner);if(!$i)continue;
        $order=planner_order($i);$t=mt_table('miv_tracking')?mt_tracker($i['id']):null;
        $paid=planner_paid($i,$order,$t);$parcels=[];$events=[];
        foreach($t?mt_parcels($i['id']):[] as $p){
            $parcels[]=$p['stage'];
            foreach(mt_stage_times($p) as $stage=>[$day,$clock])$events[]=['name'=>mt_label($stage),'parcel'=>$p['label'],'when'=>$day.($clock?'T'.$clock:'')];
        }
        usort($events,fn($a,$b)=>strcmp($a['when'],$b['when']));
        $receipts=$order?mt_rows('SELECT request_id,paid_at,note,SUM(amount) amount,MAX(created_at) recorded FROM miv_shipping_payments WHERE order_id=? GROUP BY COALESCE(request_id,CAST(id AS TEXT)),paid_at,note ORDER BY recorded DESC',[$order['id']]):[];
        if(mt_table('miv_planner_receipt_log')){
            $log=array_column(mt_rows('SELECT request_id,occurred FROM miv_planner_receipt_log WHERE invoice_id=?',[$i['id']]),'occurred','request_id');
            foreach($receipts as &$r)$r['paid_at']=$log[$r['request_id']]??$r['paid_at'];unset($r);
        }
        $state[$i['id']]=['receipts'=>$receipts,'confirmed'=>$t&&mt_paid($i,$t),'paid'=>$paid['paid'],'events'=>$events,'delivered'=>$parcels&&!array_diff($parcels,['completed']),'enabled'=>(bool)$t];
    }
    db()->commit();
    echo json_encode(['ok'=>true,'invoices'=>(object)$state,'orders'=>array_map(fn($r)=>json_decode($r['quote_json'],true),$orders)],JSON_THROW_ON_ERROR);
} catch(InvalidArgumentException $e){if(http_response_code()<400)http_response_code(422);echo json_encode(['ok'=>false,'message'=>$e->getMessage()]);}
catch(Throwable $e){error_log('Planner database operation failed: '.get_class($e));http_response_code(500);echo '{"ok":false,"message":"Could not load or save this order. Refresh and try again."}';}
