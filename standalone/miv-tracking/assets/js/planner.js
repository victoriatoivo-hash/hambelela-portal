'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy=value=>JSON.parse(JSON.stringify(value));
const cash=cents=>'N$ '+(cents/100).toLocaleString('en-NA',{minimumFractionDigits:2,maximumFractionDigits:2});
const timeInput=ms=>new Date(ms+7200000).toISOString().slice(0,16);
const current=()=>timeInput(Date.now());
const baseRates={};
function price(q){
 if(q.recorded)return q.recorded;
 let kg=0,goodsCny=0,freightCny=0;
 for(const item of q.items){
  const weight=item.weight*(item.weightType==='unit'?item.qty:1);
  kg+=weight; goodsCny+=item.price*(item.priceType==='unit'?item.qty:1);
  freightCny+=weight*q.rates[item.cargo];
 }
 const cents=n=>Math.round((n+Number.EPSILON)*100), goods=q.service==='delivery'?0:cents(goodsCny*q.rates.fx);
 const cn=cents(freightCny*q.rates.fx), na=cents(kg*q.rates.nam);
 const goodsRate=q.rates.fee==='both_3'?3:q.rates.fee==='both'?2:0;
 const freightFee=Math.floor((cn*3+50)/100), goodsFee=Math.floor((goods*goodsRate+50)/100);
 const admin=Math.round((cn+na+freightFee)*q.rates.admin/100);
 return {kg,goods,cn,na,fee:freightFee+goodsFee,admin,total:goods+cn+na+freightFee+goodsFee+admin};
}
function blankQuote(){
 return {name:'',phone:'',service:'goods',rates:copy(baseRates),items:[{name:'',qty:1,weight:'',weightType:'unit',price:'',priceType:'unit',cargo:'normal'}]};
}
let jobs=[],active=null,loaded=false,busy=false,accountSettings={};
const owner=Number(document.body.dataset.owner);
const token=document.body.dataset.csrf;
const job=()=>jobs.find(j=>j.id===active);
const doc=j=>j.invoice?.doc??j.quote;
const ref=j=>j.reference, inv=j=>j.invoice.number;
const due=j=>j.invoice?j.invoice.total_cents-j.paid:0;
const next=j=>!j.invoice?'Issue invoice':due(j)>0?'Confirm payment':!j.confirmed?'Review payment':j.delivered?'Delivered':'Update shipment';
const decimal=cents=>(cents/100).toFixed(2);
async function request(url,payload){
 const response=await fetch(url,payload?{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-MIV-CSRF':token},body:JSON.stringify(payload)}:{credentials:'same-origin',cache:'no-store'});
 if(response.redirected)throw Error('Your session expired. Sign in again.');
 const result=await response.json();
 if(!response.ok||!result.ok)throw Error(result.message||'The change could not be saved.');
 return result;
}
function storedRates(settings){
 return {fx:Number(settings.fxRate??2.5),normal:Number(settings.normalRate??90),battery:Number(settings.batteryRate??120),nam:Number(settings.namRate??70),admin:Number(settings.adminRate??8),fee:'freight'};
}
function unpack(q){
 const d={name:q.customer||'',phone:q.phone||'',service:q.quoteType==='delivery_only'?'delivery':'goods',rates:{...storedRates(q.rateSnapshot||{}),fee:q.alipay?.mode||'freight'},items:q.items.map(i=>({name:i.name||'Item',qty:Number(i.quantity)||1,weight:i.weight??'',weightType:i.weightType==='unit'?'unit':'line',price:i.price??'',priceType:i.priceType==='unit'?'unit':'line',cargo:i.cargo==='battery'?'battery':'normal',source:i.source}))};
 const p=price(d);
 d.compatible=!!q.rateSnapshot&&d.items.every(i=>Number(i.weight)>0)&&p.total===Math.round(Number(q.total)*100)&&p.goods===Math.round(Number(q.itemsNad)*100)&&p.admin===Math.round(Number(q.admin)*100);
 d.recorded={...p,total:Math.round(Number(q.total)*100),goods:Math.round(Number(q.itemsNad)*100)};
 return d;
}
function pack(d,id,reference,old={}){
 const p=price(d),r=d.rates;
 const items=d.items.map(i=>({name:i.name,quantity:i.qty,weight:i.weight,weightType:i.weightType==='unit'?'unit':'total',totalWeight:i.weight*(i.weightType==='unit'?i.qty:1),cargo:i.cargo,source:i.source||old.items?.find(v=>v.name===i.name)?.source||'Manually Entered',price:i.price,priceType:i.priceType==='unit'?'unit':'total',totalItemCny:i.price*(i.priceType==='unit'?i.qty:1)}));
 const fg=p.alipay?.freight??Math.floor((p.cn*3+50)/100);
 return {...old,id,reference,customer:d.name,phone:d.phone,quoteType:d.service==='delivery'?'delivery_only':'goods_delivery',status:old.status||'Draft',createdAt:old.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString(),rateSnapshot:{normalRate:r.normal,batteryRate:r.battery,fxRate:r.fx,namRate:r.nam,adminRate:r.admin,paymentRate:3},items,totalWeight:p.kg,itemsNad:p.goods/100,shippingTotal:(p.total-p.goods)/100,admin:p.admin/100,total:p.total/100,alipay:{mode:r.fee,goods:p.fee-fg,freight:fg,cents:p.fee,china_cents:p.cn,nam_cents:p.na},validDays:old.validDays??accountSettings.validDays??3,disclaimer:old.disclaimer??accountSettings.disclaimer};
}
function invoiceDoc(i,source){
 const snapshot=i.pricing_snapshot;
 const hasSnapshot=Array.isArray(snapshot?.items)&&snapshot.items.every(x=>x&&typeof x.name==='string')&&snapshot.rates&&typeof snapshot.rates==='object';
 const d=hasSnapshot?copy(snapshot):source?copy(source):blankQuote();
 delete d.recorded;
 const p=price(d);
 d.compatible=(hasSnapshot||source?.compatible)&&p.total===i.total_cents&&p.goods===i.products_cents&&p.cn===i.freight_china_sa_cents&&p.na===i.freight_sa_nam_cents&&p.admin===i.admin_cents&&d.items.length===i.items.length&&d.items.every((v,n)=>v.name===i.items[n].name&&v.qty===i.items[n].quantity)&&d.rates.fee===i.alipay_mode;
 d.name=i.customer;d.phone=i.phone||'';d.service=(i.service_type||(!i.products_cents?'delivery_only':'goods_delivery'))==='delivery_only'?'delivery':'goods';
 if(!d.compatible)d.items=i.items.map(v=>({name:v.name,qty:v.quantity}));
 d.recorded={...p,total:i.total_cents,goods:i.products_cents};return d;
}
async function load(){
 const [sync,list,state]=await Promise.all([request('/api.php?mode=shipping_sync'),request('/api.php?mode=invoice_list'),request('/planner-state.php')]);
 accountSettings=sync.records.find(r=>r.key==='settings')?.value||{};
 Object.assign(baseRates,storedRates(accountSettings));
 const removed=new Set(sync.records.filter(r=>r.key.startsWith('quote:')&&!r.value).map(r=>r.key));
 const rows=sync.records.filter(r=>r.key.startsWith('quote:')&&r.value);
 const known=new Set(rows.map(r=>r.value.reference));
 for(const q of state.orders)if(q?.id&&!removed.has('quote:'+q.id)&&q.reference&&Number.isFinite(Number(q.total))&&Array.isArray(q.items)&&!known.has(q.reference)){rows.push({key:'quote:'+q.id,rev:0,value:q});known.add(q.reference)}
 jobs=rows.map(r=>({id:r.key,raw:r.value,reference:r.value.reference,quote:unpack(r.value),qrev:r.rev,invoice:null,events:[],paid:0}));
 for(const i of list.invoices){
  const candidates=jobs.filter(j=>!j.invoice&&i.source_reference&&j.reference===i.source_reference);
  let j=candidates.length===1?candidates[0]:null;
  if(!j){j={id:'invoice:'+i.id,reference:i.source_reference||i.number,quote:null,qrev:0};jobs.push(j)}
  const t=state.invoices[i.id]||{};
  j.invoice={...i,doc:invoiceDoc(i,j.quote),rev:(i.revision||0)+1};j.paid=t.paid||0;j.events=t.events||[];j.delivered=t.delivered;j.enabled=t.enabled;j.receipts=t.receipts||[];j.confirmed=t.confirmed;
 }
 jobs.sort((a,b)=>String(b.raw?.updatedAt||b.raw?.createdAt||b.invoice?.issued_on||'').localeCompare(String(a.raw?.updatedAt||a.raw?.createdAt||a.invoice?.issued_on||'')));
 if(!job())active=jobs[0]?.id;
 if(job()&&!matchesGroup(job(),group))group='All orders';
 loaded=true;$('#newQuote').disabled=false;render();
}
async function submitChange(write,message){
 if(busy)return;busy=true;
 const error=$('#dialogBody .error')||$('#dialogError');error.textContent='';
 const controls=Array.from($('#modal').querySelectorAll('button:not([disabled])'));controls.forEach(b=>b.disabled=true);
 try{
  await write();
  $('#status').textContent=message;
  try{await load()}catch{loaded=false;$('#newQuote').disabled=true;$('#detail').innerHTML='';$('#jobs').innerHTML='';$('#status').textContent=message+' Refresh to reload your records.'}
  $('#modal').close();
 }catch(e){error.textContent=e.message}
 finally{busy=false;controls.forEach(b=>b.disabled=false)}
}
function freshRef(){
 const prefix=(accountSettings.quotePrefix||'MIV').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||'MIV';
 return prefix+'-'+current().slice(0,4)+'-'+crypto.randomUUID().slice(0,8).toUpperCase();
}
function invoicePayload(d){
 const p=price(d),amounts=d.items.map(i=>Math.round((i.price*(i.priceType==='unit'?i.qty:1)*d.rates.fx+Number.EPSILON)*100));
 const split=d.service==='goods'&&amounts.reduce((a,b)=>a+b,0)===p.goods;
 return {customer:d.name,phone:d.phone,service_type:d.service==='goods'?'goods_delivery':'delivery_only',weight:p.kg.toFixed(3),products:decimal(p.goods),freight_china_sa:decimal(p.cn),freight_sa_nam:decimal(p.na),admin:decimal(p.admin),alipay_mode:d.rates.fee,items:d.items.map((i,n)=>({name:i.name,quantity:i.qty,...(split?{amount:decimal(amounts[n])}:{})})),pricing_snapshot:{name:d.name,phone:d.phone,service:d.service,items:d.items,rates:d.rates}};
}
function openForm(title,html){$('#dialogError').textContent='';$('#dialogTitle').textContent=title;$('#dialogBody').innerHTML=html;if(!$('#modal').open)$('#modal').showModal()}
const button=(id,title,primary=false)=>'<button id="'+id+'" class="'+(primary?'primary':'')+'">'+title+'</button>';
let group='All orders';
const groups=['All orders','Quotes','Awaiting payment','Shipments'];
function matchesGroup(j,g){
 if(g==='Quotes')return !j.invoice;
 if(g==='Awaiting payment')return j.invoice&&due(j)>0;
 if(g==='Shipments')return j.invoice&&due(j)<=0;
 return true;
}
function initials(name){return name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()}
function renderList(){
 $('#counters').innerHTML=groups.map((g,i)=>'<button class="counter" data-group="'+i+'" aria-pressed="'+(g===group)+'"><span class="category">'+g+'</span><span class="count">'+jobs.filter(j=>matchesGroup(j,g)).length+'</span></button>').join('');
 const query=$('#search').value.trim().toLowerCase();const visible=jobs.filter(j=>matchesGroup(j,group)).filter(j=>[doc(j).name,j.quote?.name,ref(j),j.invoice&&inv(j)].filter(Boolean).join(' ').toLowerCase().includes(query));
 $('#jobs').innerHTML=visible.map(j=>'<button class="job" aria-current="'+(j.id===active)+'" data-job="'+esc(j.id)+'" data-tone="'+(j.id.length%3)+'"><span class="avatar" aria-hidden="true">'+esc(initials(doc(j).name))+'</span><small>'+esc(ref(j))+(j.invoice?' / '+inv(j):'')+'</small><b>'+esc(doc(j).name)+'</b><span class="next">'+next(j)+'</span></button>').join('')||'<p class="empty">No matching orders.</p>';
}
function timeline(j){
 if(!j.events.length)return '<p class="empty">Shipment updates will appear here.</p>';
 return '<ol class="timeline">'+j.events.slice().reverse().map(e=>'<li><b>'+esc(e.name)+'</b><small>'+esc(e.parcel)+' · '+esc(e.when.replace('T',' · '))+(e.when.includes('T')?' CAT':'')+'</small></li>').join('')+'</ol>';
}
function render(){
 renderList();if(!job()){$('#detail').innerHTML='<section class="panel"><h2>My orders</h2><p class="empty">Add a quote to start an order.</p></section>';return}
 const j=job(), d=doc(j), action=next(j), stage=!j.invoice?0:due(j)>0?1:j.events.length?3:2;
 renderList();
 if(!jobs.some(candidate=>matchesGroup(candidate,group))){
  $('#detail').innerHTML='<section class="card" id="documents"><h2>'+group+'</h2><p class="empty" id="shipment">No orders in this group yet.</p></section>';return;
 }
 const p=price(d),balance=due(j);
 const service=d.service==='delivery'?'Delivery only':'Goods + delivery';
 const status=!j.invoice?'Quote ready':balance>0?'Awaiting payment':j.events.length?esc(j.events.at(-1).name):'Paid · ready to ship';
 const totalLabel=!j.invoice?'Quote total':balance<0?'Customer credit':'Balance due';
 const amount=j.invoice?Math.abs(balance):p.total;
 const figures=j.invoice?[['Invoice total',cash(p.total)],['Paid so far',cash(p.total-balance)]]:
  [['Goods',cash(p.goods)],['Delivery & fees',cash(p.total-p.goods)]];
 const items=d.items.map(i=>'<li><span>'+esc(i.name)+'</span><small>Qty '+esc(i.qty)+'</small></li>').join('');
 const documentRow=(number,label,revision,total,id)=>'<div class="row doc"><div><b>'+esc(number)+' · '+label+'</b><small>Revision '+revision+' · '+cash(total)+'</small></div>'+button(id,'Edit '+label.toLowerCase())+'</div>';
 $('#detail').innerHTML='<section class="panel overview"><small class="eyeline">Order overview</small><h2 class="contact">'+esc(d.name)+'</h2>'+
 (d.phone?'<p class="contact-note contact">'+esc(d.phone)+'</p>':'')+
 '<div class="ticket"><div><small>'+totalLabel+'</small><strong class="amount">'+cash(amount)+'</strong></div><div class="ticket-foot"><span>'+service+'</span><b>'+esc(j.invoice?inv(j):ref(j))+'</b></div></div>'+
 '<div class="split">'+figures.map(([label,value])=>'<div><small>'+label+'</small><b>'+value+'</b></div>').join('')+'</div>'+
 '<ol class="road">'+['Quote','Invoice','Payment','Shipment'].map((label,i)=>'<li class="'+(i<=stage?'on':'')+'">'+label+'</li>').join('')+'</ol>'+
 '<div class="row actionbox"><span>'+status+'</span>'+(action==='Delivered'?'':button('advance',action,true))+'</div>'+
 '<details class="order-items"><summary>Order items · '+d.items.length+'</summary><ul>'+items+'</ul></details></section>'+
 '<div class="stack"><section class="panel" id="documents"><h3>Quotes &amp; invoices</h3><div class="documents">'+(j.quote?documentRow(ref(j),'Quote',j.qrev||1,price(j.quote).total,'editQuote'):'')+(j.invoice?documentRow(inv(j),'Invoice',j.invoice.rev,p.total,'editInvoice'):'')+'</div></section>'+
 '<section class="panel" id="shipment"><div class="heading"><h3>Shipment updates</h3>'+(j.invoice?(j.enabled?button('tracking','View customer tracking'):''):'')+'</div>'+timeline(j)+'</section>'+
 (j.receipts?.length?'<details class="panel activity"><summary>Payment history</summary>'+j.receipts.map(r=>'<p class="foot">'+cash(Math.round(Number(r.amount)*100))+' · '+esc(r.note||'Payment')+'<br><small>Received '+esc(r.paid_at.replace('T',' · '))+'</small></p>').join('')+'</details>':'')+
 (j.invoice?'<div class="panel"><a class="manage-link" href="/?classic=1&amp;invoice='+j.invoice.id+'#invoices">Open invoice / download PDF</a><br><a class="manage-link" href="/shipments.php?id='+j.invoice.id+'">Manage parcels &amp; tracking</a></div>':'')+'</div>';
}
function field(label,name,value='',type='text',attrs=''){return '<label>'+label+'<input type="'+type+'" name="'+name+'" value="'+esc(value)+'" '+attrs+'></label>'}
function select(label,name,value,options){return '<label>'+label+'<select name="'+name+'">'+options.map(([k,v])=>'<option value="'+k+'" '+(value===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'}
const numberField=(label,name,value,min=0,step='.01')=>field(label,name,value,'number','required min="'+min+'" step="'+step+'"');
function servicePicker(value){
 const options=[['goods','Goods + delivery','Charge for the items and their delivery.'],['delivery','Delivery only','Charge for shipping and handling.']];
 return '<fieldset><legend>Service</legend><div class="service-options">'+options.map(([id,label,hint])=>
  '<label><input type="radio" name="service" value="'+id+'" '+(value===id?'checked':'')+' aria-label="'+label+'"><span>'+label+'</span><small>'+hint+'</small></label>').join('')+'</div></fieldset>';
}
function itemRow(item,index=0){
 return '<details class="item" '+(index===0?'open':'')+'><summary><span class="item-title"></span><small class="item-overview"></small></summary><div class="item-body"><div class="grid">'+
  field('Item','name',item.name,'text','required maxlength="120"')+numberField('Quantity','qty',item.qty,1,1)+select('Cargo','cargo',item.cargo,[['normal','Standard'],['battery','Battery']])+
  '</div><div class="pair">'+numberField('Weight (kg)','weight',item.weight,.001,.001)+select('Weight applies to','weightType',item.weightType,[['unit','One unit'],['line','Whole item line']])+
  '</div><div class="pair goods-inputs">'+numberField('Goods price (CNY)','price',item.price,.01)+select('Price applies to','priceType',item.priceType,[['unit','One unit'],['line','Whole item line']])+
  '</div><button type="button" class="link remove">Remove item</button></div></details>';
}
function readDoc(form){
 const val=n=>form.elements.namedItem(n).value;
 return {name:val('customer').trim(),phone:val('phone').trim(),service:val('service'),rates:{fx:+val('fx'),normal:+val('normal'),battery:+val('battery'),nam:+val('nam'),admin:+val('admin'),fee:val('fee')},items:[...form.querySelectorAll('.item')].map(row=>{const get=n=>row.querySelector('[name="'+n+'"]').value;return {name:get('name').trim(),qty:+get('qty'),cargo:get('cargo'),weight:+get('weight'),weightType:get('weightType'),price:+get('price'),priceType:get('priceType')}})};
}
function edit(target){
 const j=job();
 if(target!=='new'&&!(target==='invoice'?j.invoice.doc:j.quote).compatible){
  if(target==='invoice'){location.href='/?classic=1&edit_invoice='+j.invoice.id+'#invoices';return}
  location.href='/?classic=1&quote='+encodeURIComponent(j.raw.id)+'#saved';return;
 }
 const stableId=target==='new'?'q_'+crypto.randomUUID():j?.raw?.id;
 const stableRef=target==='new'?freshRef():j.reference;
 const requestId=crypto.randomUUID();
 const d=copy(target==='new'?blankQuote():target==='invoice'?j.invoice.doc:j.quote);
 openForm(target==='new'?'Add a quote':target==='invoice'?'Edit invoice '+inv(j):'Edit quote '+ref(j),'<form id="editor"><div class="grid">'+field('Customer name','customer',d.name,'text','required maxlength="100"')+field('Contact number','phone',d.phone,'tel','maxlength="50"')+'</div>'+servicePicker(d.service)+'<fieldset class="item-set"><legend>Items</legend><div class="item-tools"><span id="itemCount"></span><button type="button" id="addItem">Add an item</button></div><div id="items">'+d.items.map(itemRow).join('')+'</div></fieldset><details id="rates"><summary>Exchange rate, freight & fees</summary><div class="grid">'+numberField('NAD per CNY','fx',d.rates.fx,.0001,.0001)+numberField('Standard CNY/kg','normal',d.rates.normal)+numberField('Battery CNY/kg','battery',d.rates.battery)+numberField('SA to Namibia N$/kg','nam',d.rates.nam)+numberField('Handling (%)','admin',d.rates.admin)+select('Alipay fee base','fee',d.rates.fee,[['freight','China freight (3%)'],['both_3','Freight (3%) + goods (3%)'],['both','Freight (3%) + goods (2%)']])+'</div></details><div class="calc" id="calc"></div>'+(j?.invoice&&target!=='new'?'<p class="muted foot">'+(target==='quote'?'This saves a quote revision. The issued invoice keeps its own revision.':'This saves a revised invoice under the same number and recalculates the balance against recorded payments.')+'</p>':'')+'<p class="error" id="error" role="alert"></p><div class="actions"><button class="primary">'+(target==='new'?'Save quote':'Save changes')+'</button></div></form>');
 const form=$('#editor');
 let goodsFee=form.elements.fee.value;
 function refresh(){
  const delivery=form.elements.service.value==='delivery';
  const fee=form.elements.fee;
  if(delivery&&!fee.disabled){goodsFee=fee.value;fee.value='freight'}
  if(!delivery&&fee.disabled)fee.value=goodsFee;
  fee.disabled=delivery;
  const d=readDoc(form),p=price(d);
  $('#itemCount').textContent=d.items.length+(d.items.length===1?' item':' items')+' · '+Number(p.kg.toFixed(3))+' kg total';
  form.querySelectorAll('.item').forEach((row,index)=>{
   const item=d.items[index],goods=row.querySelector('.goods-inputs');
   goods.hidden=delivery;
   goods.querySelectorAll('input,select').forEach(control=>control.disabled=delivery);
   row.querySelector('.item-title').textContent=item.name||'New item';
   const kg=item.weight*(item.weightType==='unit'?item.qty:1);
   row.querySelector('.item-overview').textContent='Qty '+item.qty+' · '+Number(kg.toFixed(3))+' kg';
  });
  const lines=[...(!delivery?[['Goods',p.goods]]:[]),['China to South Africa',p.cn],['South Africa to Namibia',p.na],['Alipay',p.fee],['Handling',p.admin],['Total',p.total]];
  $('#calc').innerHTML='<dl class="breakdown">'+lines.map(([label,amount])=>'<dt class="'+(label==='Total'?'sum':'')+'">'+label+'</dt><dd class="'+(label==='Total'?'sum':'')+'">'+cash(amount)+'</dd>').join('')+'</dl>';
 }
 refresh();form.oninput=refresh;form.onchange=refresh;
 form.addEventListener('invalid',e=>{const panel=e.target.closest('details');if(panel)panel.open=true},true);
 $('#addItem').onclick=()=>{
  const list=$('#items');
  list.querySelectorAll('.item').forEach(row=>row.open=false);
  list.insertAdjacentHTML('afterbegin',itemRow(blankQuote().items[0]));
  refresh();list.firstElementChild.querySelector('[name="name"]').focus();
 };
 $('#items').onclick=e=>{
  if(!e.target.closest('.remove'))return;
  if(form.querySelectorAll('.item').length===1){$('#error').textContent='Keep at least one item on the document.';return}
  e.target.closest('.item').remove();$('#error').textContent='';
  if(!$('#items .item[open]'))$('#items .item').open=true;
  refresh();
 };
 form.onsubmit=e=>{e.preventDefault();const d=readDoc(form);if(!d.name||d.items.some(i=>!i.name||(d.service==='goods'&&i.price<=0))||price(d).total<=0||d.items.length>100){$('#error').textContent='Enter the customer and up to 100 named items with positive weights and prices for goods.';return}
 submitChange(async()=>{
  if(target==='invoice'){
   await request('/api.php',{action:'invoice_update',invoice_id:j.invoice.id,revision:j.invoice.revision||0,request_id:requestId,...invoicePayload(d)});
  }else{
   const value=pack(d,stableId,stableRef,j?.raw&&target!=='new'?j.raw:{});
   await request('/api.php',{action:'shipping_sync',owner,key:'quote:'+stableId,rev:target==='new'?0:j.qrev,value});active='quote:'+stableId;
  }
 },target==='invoice'?'Invoice revision saved.':'Quote saved.')};
}
function issue(j){
 if(!j.quote.compatible){location.href='/?classic=1&quote='+encodeURIComponent(j.raw.id)+'#saved';return}
 const requestId=crypto.randomUUID();

 openForm('Issue invoice','<p>Issue an invoice for <b>'+esc(j.quote?.name)+'</b> from '+esc(ref(j))+' for <b>'+cash(price(j.quote).total)+'</b>?</p><p class="muted foot">The saved quote and its calculator settings stay in this job.</p><div class="actions">'+button('issue','Issue invoice',true)+'</div>');
 $('#issue').onclick=()=>submitChange(async()=>{
  if(!j.qrev)await request('/api.php',{action:'shipping_sync',owner,key:j.id,rev:0,value:j.raw});
  await request('/api.php',{action:'invoice_issue',source_reference:j.reference,quote_total:decimal(price(j.quote).total),issued_on:current().slice(0,10),request_id:requestId,...invoicePayload(j.quote)});
 },'Invoice issued.');
}
const dateField=(label,value)=>field(label,'when',value,'datetime-local','required min="2000-01-01T00:00" max="'+current()+'"');
function payment(j){
 const requestId=crypto.randomUUID();
 openForm('Confirm payment','<form id="payment"><p>Balance on '+inv(j)+' &nbsp; <b>'+cash(due(j))+'</b></p><div class="grid foot">'+numberField('Amount received (N$)','amount',(due(j)/100).toFixed(2),.01)+dateField('Received at (Namibia time)',current())+field('Payment reference','reference','','text','required maxlength="100"')+'</div><p class="error" id="error" role="alert"></p><div class="actions"><button class="primary">Record payment</button></div></form>');
 $('#payment').onsubmit=e=>{e.preventDefault();const f=e.target.elements,amount=Math.round(+f.amount.value*100),reference=f.reference.value.trim();if(!reference||amount>due(j)||amount<=0){$('#error').textContent='Enter a reference and an amount up to the balance due.';return}
 submitChange(()=>request('/planner-state.php',{invoice_id:j.invoice.id,revision:j.invoice.revision||0,expected_paid:j.paid,amount,when:f.when.value,reference,request_id:requestId}),'Payment recorded.')};
}
$('#detail').onclick=e=>{const j=job(),b=e.target.closest('button');if(!b||!j)return;
 if(b.id==='editQuote'||b.id==='editInvoice')return edit(b.id==='editQuote'?'quote':'invoice');
 if(b.id==='tracking'){const form=document.createElement('form');form.method='POST';form.action='/tracking';
  for(const [name,value] of Object.entries({csrf:token,number:inv(j)})){const input=document.createElement('input');input.type='hidden';input.name=name;input.value=value;form.append(input)}
  document.body.append(form);form.submit();return}
 if(b.id==='advance'){if(!j.invoice)issue(j);else if(due(j)>0)payment(j);else location.href='/shipments.php?id='+j.invoice.id}

};
$('#counters').onclick=e=>{
 const b=e.target.closest('[data-group]');if(!b)return;
 group=groups[Number(b.dataset.group)];$('#search').value='';
 const first=jobs.find(j=>matchesGroup(j,group));
 if(first&&!matchesGroup(job(),group))active=first.id;
 $('#status').textContent='';render();
};
$('#jobs').onclick=e=>{const b=e.target.closest('[data-job]');if(b){active=b.dataset.job;$('#status').textContent='';render();if(matchMedia('(max-width:720px)').matches)$('#detail').scrollIntoView({block:'start'})}};
const navigation=document.querySelector('.bottomnav');
function markSection(){
 const target=location.hash||'#home';
 navigation.querySelectorAll('a').forEach(a=>a.setAttribute('aria-current',String(a.hash===target)));
}
addEventListener('hashchange',markSection);markSection();
$('#newQuote').onclick=()=>edit('new');$('#close').onclick=()=>{if(!busy)$('#modal').close()};$('#modal').oncancel=e=>{if(busy)e.preventDefault()};$('#search').oninput=renderList;
load().then(()=>$('#status').textContent='').catch(e=>$('#status').textContent=e.message+' Reload to try again.');
