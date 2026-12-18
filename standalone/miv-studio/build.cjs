const fs=require('node:fs')
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8'),out=(f,v)=>fs.writeFileSync('../miv/'+f,v)
const bundle=JSON.parse(read('../miv-bundle.json'))
const css=bundle['standalone/miv/assets/css/miv-shipping.css']
const i=css.indexOf('@font-face{font-family:"MIV Manrope"')
const font=css.slice(css.lastIndexOf('/*',i),css.indexOf('}',i)+1)
const wave=bundle['standalone/miv/index.php'].match(/<svg class="ticket-art".*?<\/svg>/)[0]
const palette=bundle['standalone/miv/assets/js/miv-shipping.js'].match(/const budgetPalette=(\[.*?\])/)[1]
const planner=read('../miv-tracking/assets/js/planner.js')
const part=(v,a,b)=>{const i=v.indexOf(a),j=v.indexOf(b,i+1);if(i<0||j<0)throw Error(a);return v.slice(i,j)}
const converters=part(planner,'async function request','async function load()')+part(planner,'function freshRef','function openForm')
const icons=read('icons.json')
const design=read('design.js').replace('/*wave*/',()=>JSON.stringify(wave)).replace('/*palette*/',palette)
const live=read('live.js').replace('/*PLANNER_CONVERTERS*/',()=>converters)
const app=read('app.js')
const writer=bundle['standalone/miv/assets/js/miv-shipping.js']
// Keep issued PDFs consistent with the documents customers received before Studio.
const pdf='const defaultTerms='+JSON.stringify(writer.match(/disclaimer:'([^']+)'/)[1])+';\n'+part(writer,'function alipayFees','function restrictAlipay')+
 part(writer,'function invoiceService','function invoiceLine')+
 part(writer,'function invoiceBankLines','let billingOriginal')+
 part(writer,'const invoiceGradient=',"$('#newInvoice').onclick")+
 'function invoiceMoney(c){return money(c)}\n'+
 'function makePdf(q){const num=x=>Number(x)||0,money=x=>invoiceMoney(cents(x)),deliveryOnly=q=>q.quoteType==="delivery_only",roundMoney=n=>cents(n)/100;\n'+
 part(writer,'function quoteFeeView','function calculate(')+
 part(writer,'function makePdf(q){','async function sharePdf').slice('function makePdf(q){'.length)
 .replace('q.disclaimer||settings.disclaimer','q.disclaimer')
 .replace('if(!deliveryOnly(q))doc.text(money(num(i.totalItemCny)*num(q.rateSnapshot.fxRate))','if(!deliveryOnly(q)&&q.rateSnapshot?.fxRate&&i.totalItemCny!=null)doc.text(money(num(i.totalItemCny)*num(q.rateSnapshot.fxRate))')

const license=part(read('../../standalone/miv-studio/license.txt'),'/*','END')
const js="'use strict';\n"+license+'\nconst icons='+icons+';\n'+design+'\n'+live+'\n'+pdf+'\n'+read('documents.js')+'\n'+read('order-details.js')+'\n'+read('dispatch.js')+'\n'+read('shipping.js')+'\n'+app
if(/localStorage|Sample document|Demo workspace|function seed\(/.test(js))throw Error('Fixture code in production')
out('assets/js/studio.js',js)
out('assets/css/studio.css',font+read('style.css')+read('design.css')+read('shipping.css'))
out('studio-state.php',read('studio-state.php'))
out('studio.php',read('studio.php').replace('<!--ART-->',()=>read('flight.svg')))
out('assets/css/studio-shell.css',font+read('shell.css'))
const legacy=p=>read('../miv/'+p)
function update(p,changes){
 let s=legacy(p)
 for(const [a,b] of changes){
  if(s.split(a).length!==2)throw Error('Unexpected '+p+' anchor '+a.slice(0,40))
  s=s.replace(a,()=>b)
 }
 out(p,s)
}
const identity=part(app,'<div class="brand">','</svg><div>MIV')+'</svg><div>MIV<span>SHIPPING</span></div></div>'
const mark=identity.replace('class="brand"','class="studioIdentity"')
const icon=JSON.parse(icons)
const shellLink='<link rel="stylesheet" href="/assets/css/studio-shell.css?v=<?=substr(hash_file(\'sha256\',__DIR__.\'/assets/css/studio-shell.css\'),0,12)?>">'
function nav(section){
 const links=[['home','House','Home'],['orders','ClipboardList','Orders'],['warehouse','Warehouse','Warehouse'],['shipments','Plane','Shipments'],['more','Ellipsis','More']]
 return '<nav class="studioNav" aria-label="Main">'+mark.replace('#2d2c36','#ffdf43').replace('#ffe34b','#302e3a')+links.map(([p,i,label])=>'<a href="/planner.php#'+p+'" '+(p===section?'class="selected" aria-current="page"':'')+'><svg aria-hidden="true" viewBox="0 0 24 24">'+icon[i]+'</svg>'+label+'</a>').join('')+'</nav>'
}
const oldEntry='if(!location.hash && !location.search)location.replace("/planner.php")'
const openStudio=`function routeDocument(){
 const args=new URLSearchParams(location.search),hash=location.hash.slice(1)
 const jump=route=>location.replace('/planner.php'+(route?'#'+route:''))
 for(const key of ['edit_invoice','invoice','quote']){
  if(args.get(key)){jump('open/'+key+'/'+encodeURIComponent(args.get(key)));return}
 }
 if(['saved','quotes','quote','invoices','invoice'].includes(hash)){
  jump(hash==='quote'?'new':hash.startsWith('inv')?'orders/invoices':'orders/quotes');return
 }
 if(!hash&&!location.search)jump('')
}
window.addEventListener('hashchange',routeDocument);routeDocument()`
update('index.php',[
 [oldEntry,openStudio],
 ['</head>',shellLink+'</head>'],
 ['<div class="account-bar">',nav('more')+'<div class="account-bar">']
])
update('shipments.php',[
 ['<nav class="mt-nav">',shellLink+nav('shipments')+'<nav class="mt-nav">'],
 ['<header class="miv-hero">','<header class="miv-hero">'+wave],
 ["if($_SERVER['REQUEST_METHOD']==='POST'){", `if($id&&mt_table('miv_studio')){
 $studio=mt_row('SELECT info FROM miv_studio WHERE owner_id=?',[$owner]);
 if(isset(json_decode($studio['info']??'{}',true)['orders'][$id])){
  if(isset($_POST['studio'])){http_response_code(409);header('Content-Type: application/json');echo '{"ok":false,"message":"Shipment changed. Reload the order."}';exit;}
  header('Location: /planner.php#shipment/'.$id,true,303);exit;
 }
}
${read('shipment-service.php').slice(5)}
if($_SERVER['REQUEST_METHOD']==='POST'){`]
])
update('track.php',[
 ['<header class="miv-hero">',shellLink+mark+'<header class="miv-hero">'+wave],
 ['<?php mt_customer_timeline($i,$t,$private); ?>',read('customer.php')+'<?php if(!studio_customer($i,$t))mt_customer_timeline($i,$t,$private); ?>']
])
update('planner-state.php',[
 ["function planner_paid",read('order-details.php').slice(5)+'\nfunction planner_paid'],
 ["SELECT quote_reference,quote_json FROM","SELECT id,quote_reference,customer_name,phone,products_total,shipping_total,total_amount,total_weight,payment_plan,order_stage,accepted_at,quote_json FROM"],
 ["SELECT request_id,paid_at,note,SUM(amount)","SELECT request_id,paid_at,note,GROUP_CONCAT(DISTINCT payment_method) method,SUM(amount)"],
 ["$state[$i['id']]=[","$receiving=$t?studio_receiving($i):null;\n        $state[$i['id']]=["],
 ["$parcels=[];$events=[];","$parcels=[];$events=[];$routes=[];"],
 ["foreach(mt_stage_times($p) as $stage",`$times=mt_stage_times($p);
            $hasActivity=(bool)$times||!in_array($p['stage'],['paid','awaiting'],true)||
                mt_row('SELECT 1 FROM miv_tracking_events WHERE parcel_id=? LIMIT 1',[$p['id']])!==null;
            $routes[]=studio_parcel_details((int)$p['id'])+['pickupEta'=>mt_pickup_eta($p),'hasActivity'=>$hasActivity,'id'=>(int)$p['id'],'label'=>$p['label'],'stage'=>$p['stage'],'version'=>(int)$p['version'],'times'=>(object)$times,'eta_sa'=>$p['eta_sa'],'eta_na'=>$p['eta_na'],'ship_on'=>$p['ship_on'],'delay'=>$p['delay']];
            foreach($times as $stage`],
 ["'ok'=>true,'invoices'=>","'ok'=>true,'stages'=>mt_stages(),'orderDetails'=>studio_order_details($orders,$owner),'invoices'=>"],
 ["'enabled'=>(bool)$t", "'enabled'=>(bool)$t,'paidOn'=>$t['paid_on']??null,'inProgress'=>$t&&mt_order_started($i['id']),'routes'=>$routes,'version'=>$t['version']??0,'receiving'=>$receiving,'received'=>$receiving['received']??0"]
])
update('planner.php',[
 ["require_role('owner_admin');","require_role('owner_admin');\nif(!isset($_GET['classic'])){require __DIR__.'/studio.php';exit;}"]
])
