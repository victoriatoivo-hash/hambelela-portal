<?php
define('DB_NAME','fixture'); define('EMPTY_TRASH_DAYS', (int)($argv[1] ?? 30));
class WP_REST_Response { public $data,$status; function __construct($d,$s=200){$this->data=$d;$this->status=$s;} }
class WP_Error {function get_error_message(){return 'Fixture sync failure';}}
function is_wp_error($r){return $r instanceof WP_Error;}
function absint($v){return abs((int)$v);} function clean_post_cache($id){} function wc_delete_shop_order_transients($id){} function current_time($f){return '2026-12-03 12:00:00';}
class Hambelela_POS_Staff {
 static $actor=['employee_id'=>7,'name'=>'Fixture employee'], $fail='', $calls=[];
 static function verified_actor(){return self::$actor;}
 static function order_bin_sync($op,$id,$tag){self::$calls[]=$op;return self::$fail===$op?new WP_Error:['ok'=>true];}
}
class FixtureDB {public $prefix='wp_', $locked=true,$released=0;function prepare($sql,...$p){return $sql;}function get_var($sql){if(strpos($sql,'RELEASE_LOCK')!==false){$this->released++;return 1;}return $this->locked?1:0;}}
$wpdb=new FixtureDB;
class WC_Order {
 public $status='processing',$meta=[],$calls=0,$fail=false,$throwAfter=false,$notes=[], $total=125,$items=['line'], $type='shop_order';
 function get_type(){return $this->type;} function has_status($s){return $this->status===$s;}function get_meta($k,$x){return $this->meta[$k]??'';}
 function update_meta_data($k,$v){$this->meta[$k]=$v;}function save_meta_data(){}function add_order_note($s){$this->notes[]=$s;}
 function delete($force){if($force!==false)throw new Exception('PERMANENT DELETE FORBIDDEN');$this->calls++;if($this->fail)return;$this->status='trash';if($this->throwAfter)throw new Exception('Post-trash hook failure');}
}
function wc_get_order($id){return $GLOBALS['order'];}
class Request {public $id=42,$confirm=42;function get_param($k){return $k==='id'?$this->id:($k==='confirm_order_id'?$this->confirm:null);}}
eval('class HPOS_API {'.file_get_contents(__DIR__.'/api-method.php.txt').'}');
function check($x,$msg){if(!$x)throw new Exception($msg);}
function reset_fixture(){global $order,$wpdb;$order=new WC_Order;$wpdb=new FixtureDB;Hambelela_POS_Staff::$actor=['employee_id'=>7,'name'=>'Fixture employee'];Hambelela_POS_Staff::$fail='';Hambelela_POS_Staff::$calls=[];}
reset_fixture();$req=new Request;
if(EMPTY_TRASH_DAYS===0){check(HPOS_API::trash_order($req)->status===409,'disabled bin refused');check(!$order->calls,'no deletion');echo "PASS disabled Bin\n";exit;}
$r=HPOS_API::trash_order($req);check($r->status===200&&$order->status==='trash','normal delete');check($order->total===125&&$order->items===['line'],'financial data preserved');check($order->meta['_hpos_bin_actor']['employee_id']===7,'actor verified');check($wpdb->released===1,'lock released');
$r=HPOS_API::trash_order($req);check($order->calls===1&&count($order->notes)===1,'idempotent retry');
reset_fixture();Hambelela_POS_Staff::$actor=null;check(HPOS_API::trash_order($req)->status===401&&!$order->calls,'unauthenticated refused');
reset_fixture();$req->confirm=43;check(HPOS_API::trash_order($req)->status===400&&!$order->calls,'confirmation mismatch');$req->confirm=42;
reset_fixture();$wpdb->locked=false;check(HPOS_API::trash_order($req)->status===409&&!$order->calls,'concurrent edit refused');
reset_fixture();$order=null;check(HPOS_API::trash_order($req)->status===404,'missing order');
reset_fixture();$order->type='shop_order_refund';check(HPOS_API::trash_order($req)->status===404&&!$order->calls,'refund record refused');
reset_fixture();Hambelela_POS_Staff::$fail='prepare';check(HPOS_API::trash_order($req)->status===409&&!$order->calls,'portal failure prevents website deletion');
reset_fixture();$order->fail=true;check(HPOS_API::trash_order($req)->status===409&&Hambelela_POS_Staff::$calls===['prepare','rollback'],'failed trash compensates portal');
reset_fixture();$order->fail=true;Hambelela_POS_Staff::$fail='rollback';check(strpos(HPOS_API::trash_order($req)->data['error'],'paused')!==false,'rollback failure explicit');
reset_fixture();$order->throwAfter=true;check(HPOS_API::trash_order($req)->status===200&&Hambelela_POS_Staff::$calls===['prepare'],'post-trash exception reconciles actual state');
reset_fixture();check(HPOS_API::order_bin_status()->data['ready']===true&&!$order->calls,'read-only readiness');Hambelela_POS_Staff::$fail='probe';check(HPOS_API::order_bin_status()->status===409,'readiness failure');
echo "PASS native trash: verified employee, confirmation, concurrency, missing/refund guards, recovery, retry, totals and items preserved\n";

