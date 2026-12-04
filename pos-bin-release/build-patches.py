from pathlib import Path
import json
p=Path(__file__).resolve().parent
patches={
'hambelela-pos/includes/class-hpos-api.php':[
 {'old':'    public static function routes() {','new':(p/'api-method.php.txt').read_text()+'    public static function routes() {'},
 {'old':"        $n = 'hpos/v1';",'new':"        $n = 'hpos/v1';\n        register_rest_route($n,'/order-bin-status',['methods'=>'GET','callback'=>[__CLASS__,'order_bin_status'],'permission_callback'=>[__CLASS__,'can']]);\n        register_rest_route($n,'/orders/(?P<id>\\d+)/trash',['methods'=>'POST','callback'=>[__CLASS__,'trash_order'],'permission_callback'=>[__CLASS__,'can']]);"},
 {'old':'            return $order instanceof WC_Order;','new':"            return $order instanceof WC_Order && !$order->has_status('trash');"},
 {'old':"    private static function update_order_with_stock($req) {\n        $o = wc_get_order(intval($req->get_param('id')));\n        if (!$o) return new WP_REST_Response(['error'=>'Not found'],404);",'new':"    private static function update_order_with_stock($req) {\n        $o = wc_get_order(intval($req->get_param('id')));\n        if (!$o) return new WP_REST_Response(['error'=>'Not found'],404);\n        if ($o->has_status('trash')) return new WP_REST_Response(['error'=>'This order is in the Bin. Refresh Orders before continuing.'],409);"}
],
'hambelela-pos-staff/hambelela-pos-staff.php':[
 {'old':'    public static function staff_allowed($route,$method,$params=[]) {','new':(p/'staff-method.php.txt').read_text()+"    public static function staff_allowed($route,$method,$params=[]) {\n        if ($method === 'GET' && $route === '/hpos/v1/order-bin-status') return true;\n        if ($method === 'POST' && preg_match('#^/hpos/v1/orders/[1-9][0-9]*/trash$#D', $route) === 1) return true;"}
],
'hambelela-pos/assets/js/pos.js':[
 {'old':'function showOrderDetail(o){','new':(p/'ui-method.js').read_text()+'function showOrderDetail(o){'},
 {'old':"      el('button',{cls:'hbtn',onClick:function(){closeModal();showEditOrderModal(o);}},['Edit Order']),",'new':"      el('button',{cls:'hbtn',onClick:function(){closeModal();showEditOrderModal(o);}},['Edit Order']),\n      el('button',{cls:'hbtn',style:{color:'#a32121',borderColor:'#a32121'},onClick:function(){showDeleteOrderModal(o);}},['Delete Order']),"},
 {'old':"  S.ordersSyncing=true;\n  apiForce('/orders?per_page=50').then(function(d){",'new':"  S.ordersSyncing=true;\n  var binEpoch=S.orderBinEpoch||0;\n  apiForce('/orders?per_page=50').then(function(d){\n    if(binEpoch!==(S.orderBinEpoch||0))return;"},
 {'old':"    newOrders.slice(0,3).forEach(notifyNewOrder);",'new':"    if(S.page==='orders')fetchOrders({silent:true});\n    newOrders.slice(0,3).forEach(notifyNewOrder);"}
],
'hambelela-pos/hambelela-pos.php':[
 {'old':' * Version:     4.8.13','new':' * Version:     4.8.14'},
 {'old':"define('HPOS_VERSION',    '4.8.13');",'new':"define('HPOS_VERSION',    '4.8.14');"}
]}
(p/'native-patches.json').write_text(json.dumps(patches,indent=2))
print('Prepared four native file patches; no production files written.')

