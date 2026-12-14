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
const license=part(read('../../standalone/miv-studio/license.txt'),'/*','END')
const js="'use strict';\n"+license+'\nconst icons='+icons+';\n'+design+'\n'+live+'\n'+app
if(/localStorage|Sample document|Demo workspace|function seed\(/.test(js))throw Error('Fixture code in production')
out('assets/js/studio.js',js)
out('assets/css/studio.css',font+read('style.css')+read('design.css'))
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
update('index.php',[
 ['</head>',shellLink+'</head>'],
 ['<div class="account-bar">',nav('more')+'<div class="account-bar">']
])
update('shipments.php',[
 ['<nav class="mt-nav">',shellLink+nav('shipments')+'<nav class="mt-nav">'],
 ['<header class="miv-hero">','<header class="miv-hero">'+wave],
 ["if($_SERVER['REQUEST_METHOD']==='POST'){", `if($id&&mt_table('miv_studio')){
 $studio=mt_row('SELECT info FROM miv_studio WHERE owner_id=?',[$owner]);
 if(isset(json_decode($studio['info']??'{}',true)['orders'][$id])){
  header('Location: /planner.php#invoice/'.$id,true,303);exit;
 }
}
if($_SERVER['REQUEST_METHOD']==='POST'){`]
])
update('track.php',[
 ['<header class="miv-hero">',shellLink+mark+'<header class="miv-hero">'+wave],
 ['<?php mt_customer_timeline($i,$t,$private); ?>',read('customer.php')+'<?php if(!studio_customer($i,$t))mt_customer_timeline($i,$t,$private); ?>']
])
update('planner-state.php',[
 ["'enabled'=>(bool)$t", "'enabled'=>(bool)$t,'paidOn'=>$t['paid_on']??null,'inProgress'=>$t&&mt_order_started($i['id'])"]
])
update('planner.php',[
 ["require_role('owner_admin');","require_role('owner_admin');\nif(!isset($_GET['classic'])){require __DIR__.'/studio.php';exit;}"]
])
