'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], app=$('#app'),sheet=$('#sheet'),copy=x=>JSON.parse(JSON.stringify(x))
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const I=n=>n?`<svg class="i" aria-hidden="true" viewBox="0 0 24 24">${icons[n]||''}</svg>`:''
const btn=(a,t,i='',cls='btn',extra='')=>`<button type="button" data-a="${e(a)}" class="${cls}" ${extra}>${I(i)}${t}</button>`
const link=(a,t)=>btn(a,t+I('ChevronRight'),'','link')
const ico=(i,c='soft')=>`<span class="icon ${c}">${I(i)}</span>`
const pill=(s,c='soft')=>`<span class="pill ${c}">${e(s)}</span>`
const empty=(t,i='Inbox')=>`<div class="empty">${ico(i)}${e(t)}</div>`
const panel=(title,body,action='',cls='list')=>`<section class="card"><div class="head between"><h2>${title}</h2>${action}</div><div class="${cls}">${body}</div></section>`
const money=n=>(n<0?'−N$ ':'N$ ')+(Math.abs(n)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const cents=n=>Math.round((Number(n)+Number.EPSILON)*100)
const kg=n=>+n.toFixed(3)+' kg'
const sum=(arr,fn)=>arr.reduce((a,b)=>a+fn(b),0)
const initials=n=>e(n.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase())
const avatar=(n,k=0)=>`<span class="icon avatar ${['mint','orange','blue','lilac','honey'][[...String(k)].reduce((a,c)=>a+c.charCodeAt(0),0)%5]}">${initials(n)}</span>`
const stamp=(days=0,hour='')=>{const s=new Date(Date.now()+7200000+days*86400000).toISOString().slice(0,16);return hour?s.slice(0,11)+hour:s}
const date=(s,long=false)=>s?new Date(s.slice(0,10)+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:long?'long':'short',year:long?'numeric':undefined,weekday:long?'long':undefined,timeZone:'UTC'}):'—'
const dt=s=>s?date(s)+(s.length>=16?' · '+e(s.slice(11,16)):''):'—'
const days=(a,b=stamp())=>Math.max(0,(Date.parse(b.slice(0,10))-Date.parse(a.slice(0,10)))/86400000)
const brand=`<div class="brand"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="22" fill="#2d2c36"/><path transform="translate(6.5 7.5) scale(1.23)" fill="none" stroke="#ffe34b" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M3 16V7l6 7 5-7v9m2-9 3 9 3-9"/></svg><div>MIV<span>SHIPPING</span></div></div>`
const stages=['Packed in China','Departed China','Arrived in South Africa','Departed South Africa','Arrived in Namibia','Customs cleared','Ready for collection']
const states=['Preparing','To South Africa','In South Africa','To Namibia','At customs','Customs cleared','Ready for collection']
const defaultRates={fx:2.5,normal:90,battery:120,nam:70,admin:8,fee:'freight'}
function price(q){
 if(q.recorded)return q.recorded
 let weight=0,goodsCny=0,freightCny=0
 for(const i of q.items){
  const w=i.weight*(i.weightType==='unit'?i.qty:1)
  weight+=w;goodsCny+=i.price*(i.priceType==='unit'?i.qty:1);freightCny+=w*q.rates[i.cargo]
 }
 const r=q.rates,goods=q.service==='delivery'?0:cents(goodsCny*r.fx),cn=cents(freightCny*r.fx),na=cents(weight*r.nam)
 const alipay=alipayFees(q.service==='delivery'?'freight':r.fee,goods,cn)
 const fee=alipay.cents,admin=Math.round((cn+na+alipay.freight)*r.admin/100)
 return {kg:weight,weight,goods,cn,na,alipay,fee,admin,total:goods+cn+na+fee+admin}
}
const unit=(name='',qty=1,weight='',price='',cargo='normal')=>({name,qty,weight,price,cargo,weightType:'unit',priceType:'unit'})
const ref=o=>e(o.reference||''), inv=o=>e(o.number||''), service=q=>q.service==='goods'?'Goods + Delivery':'Delivery Only'
const uid=()=>Math.random().toString(36).slice(2,11)
let db
let timer
function toast(t){clearTimeout(timer);$('#toast').textContent=t;timer=setTimeout(()=>$('#toast').textContent='',3700)}
const order=id=>db.orders.find(o=>o.id==id),batch=id=>db.batches.find(b=>b.id===id),doc=o=>o.invoice||o.q
const all=()=>db.orders.flatMap(o=>o.parcels.map(p=>({p,o})))
const members=b=>all().filter(({p})=>p.batch===b.id)
const dates=p=>p.dates||batch(p.batch)?.dates||[]
const stage=p=>p.handover?7:dates(p).filter(Boolean).length-1
const place=p=>stage(p)<1?'China':stage(p)<4?'In transit':stage(p)<7?'Namibia':'Completed'
const paid=o=>sum(o.payments,x=>x.amt)
const items=o=>doc(o).items, totalQty=o=>sum(items(o),i=>i.qty)
const received=(o,k)=>sum(o.parcels,p=>k==null?sum(p.qty,x=>x):p.qty[k]||0)
const remaining=o=>totalQty(o)-received(o)
const age=(p,na=false)=>{const d=dates(p);return na?d[4]?days(d[4],p.handover?.at):0:days(p.at,d[1]||stamp())}
const fees=p=>Math.max(0,age(p)-db.cnFree)*db.cnFee*100+Math.max(0,age(p,true)-db.naFree)*db.naFee*100
const storage=o=>sum(o.parcels,p=>p.finalFee??fees(p))
const balance=o=>price(doc(o)).total+storage(o)-paid(o)
const funded=o=>!!o.invoice&&paid(o)>=price(doc(o)).total
const complete=o=>o.savedOnly?o.savedOrder.order_stage==='completed':o.delivered&&!partial(o)||totalQty(o)>0&&!remaining(o)&&o.parcels.every(p=>p.handover)&&balance(o)<=0
function status(o){
 if(o.savedOnly)return [savedStage(o),complete(o)?'mint':'blue']
 if(complete(o))return ['Completed','mint']
 if(partial(o))return ['Part shipped','honey']
 if(o.existing)return [parcelLocations(o).find(x=>x.zone!=='done')?.status||'Completed','blue']
 if(!o.invoice)return ['Quote','honey']
 if(!funded(o))return ['Awaiting payment','orange']
 if(!o.ordered)return [o.invoice.service==='delivery'?'Awaiting supplier':'To purchase','blue']
 if(remaining(o))return [received(o)?'Part received':'Awaiting arrival','honey']
 const s=Math.min(...o.parcels.map(stage))
 return s===-1?['In China','mint']:s===7?['Balance due','orange']:[states[s],s===6?'mint':'blue']
}
function step(o){
 if(o.invoice&&funded(o)&&(o.existing||!o.confirmed))return ['manage',complete(o)?'View shipment':'Manage shipment']
 if(!o.invoice)return ['issue','Issue invoice']
 if(!funded(o))return ['pay','Record payment']
 if(!o.ordered)return ['buy',o.invoice.service==='delivery'?'Confirm supplier order':'Record purchase']
 if(remaining(o))return ['receive','Receive items']
 if(o.parcels.some(p=>!p.batch))return ['assign','Assign shipment']
 if(o.parcels.some(p=>stage(p)<6))return ['progress','Update shipment']
 if(balance(o)>0)return ['pay','Settle balance']
 if(!complete(o))return ['handover','Record handover']
 return ['track','View tracking']
}
const log=(o,text,at=stamp())=>o.log.unshift({text,at})
const tasks=()=>db.orders.filter(o=>!o.savedOnly&&!complete(o)).map(o=>{
 const [act,label]=step(o), task={manage:['Plane','blue','Update shipment'],issue:['FileText','honey','Quote ready'],pay:['Wallet','orange','Payment due'],buy:['ShoppingBag','lilac','Paid order'],receive:['PackagePlus','blue','Awaiting items'],assign:['Boxes','mint','Ready to ship'],handover:['PackageCheck','mint','Ready for collection'],progress:['Plane','blue','In transit']}[act]
 const late=db.configured&&o.parcels.some(p=>stage(p)===6&&db.configured&&age(p,true)>db.naFree)
 const review=db.configured&&o.parcels.some(p=>place(p)==='China'&&age(p)>db.cnFree)
 return {o,act,label,task:late?['Clock','rose','Overdue collection']:review?['Clock','orange','Review storage']:task,rank:late?0:review?1:({buy:2,pay:3,assign:4,receive:5,issue:6,handover:7,progress:8}[act])}
}).sort((a,b)=>a.rank-b.rank||String(b.o.created).localeCompare(a.o.created))
let page='home',key='',filter='',term='',month=stamp().slice(0,7)
const menus=[['home','House','Home'],['orders','ClipboardList','Orders'],['warehouse','Warehouse','Warehouse'],['shipments','Plane','Shipments'],['more','Ellipsis','More']]
const path=()=>location.hash.slice(1)||'home'
function nav(route){if(route===path())readRoute();else location.hash=route}
function readRoute(){
 if(!ready||busy)return
 if(sheet.open)sheet.close()
 ;[page,key='',filter='']=path().split('/')
 if(page==='open'){
  const keyBefore=key,match=db.orders.find(o=>key==='quote'?String(o.raw?.id)===decodeURIComponent(filter):o.original?.id===Number(filter))
  window.history.replaceState(null,'','#'+(match?'order/'+match.id:'orders'))
  readRoute()
  if(!match){toast('Document unavailable');return}
  if(keyBefore==='edit_invoice')editor(match)
  else documentView(match,keyBefore==='quote'?'Quote':'Invoice')
  return
 }
 if(['quotes','saved','invoices','quote','new'].includes(page)){
  const create=page==='new'||page==='quote'
  window.history.replaceState(null,'','#orders/'+(page==='invoices'?'invoices':'quotes'))
  readRoute();if(create)editor();return
 }
 if(page==='shipments'){
  if(key==='arrived')key='na'
  if(key==='prep')key='active'
  if(!shipmentViews.some(([group])=>group===key))key='all'
 }
 if(page==='invoice'){
  const match=db.orders.find(o=>o.original?.id===Number(key))
  nav(match?'order/'+match.id:'orders');return
 }
 if(page==='budget'){location.replace('/?workspace=1#budgets');return}
 term='';render();window.scrollTo(0,0)
}
window.onhashchange=readRoute
const tab=(list,active,to)=>sel('','viewFilter',to+active,list.map(([k,t])=>[to+k,t]),'viewfilter')+`<div class="tabs">${list.map(([id,t])=>btn('go:'+to+id,e(t),'',id===active?'active':'')).join('')}</div>`
const search=placeholder=>`<div class="search">${I('Search')}<input type="search" id="search" aria-label="${e(placeholder)}" placeholder="${e(placeholder)}" value="${e(term)}"></div>`
const timeSort=(a,b)=>b.at.localeCompare(a.at)
const back=(to,t)=>btn('go:'+to,t,'ArrowLeft','crumb')
const counts=(title,n)=>title+` <span class="count">${n}</span>`
const nextBtn=(o,cls='btn yellow')=>btn(step(o)[0]+':'+o.id,step(o)[1],'',cls)
const details=(rows)=>`<div class="money">${rows.map(([k,v,c])=>`<div class="between ${c||''}"><span>${k}</span><b class="right">${v}</b></div>`).join('')}</div>`
const palette=['mint','honey','blue','orange']
function metric(to,i,title,n,hint,k){
 return btn('go:'+to,`${wave}<span class="between">${ico(i)}${I('ArrowUpRight')}</span><span><h3>${title}</h3><b>${n}</b><small>${hint}</small></span>`,'','metric tap tile'+k)
}
function taskRows(list){return list.map(({o,task:[ic,c,t],act,label})=>`<div class="line">${ico(ic,c)}${btn('go:order/'+o.id,`<b>${e(doc(o).name)}</b><small>${ref(o)} · ${t}</small>`,'','grow')}<div class="end">${btn(['progress','handover','pay','assign'].includes(act)?'go:order/'+o.id:act+':'+o.id,['progress','handover','pay','assign'].includes(act)?'View order':label,'','btn')}</div></div>`).join('')||empty('All tasks are complete','Check')}
const currentStage=b=>b.dates.filter(Boolean).length-1
const travelling=p=>stage(p)>0&&stage(p)<4
const movingBatch=b=>members(b).some(({p})=>travelling(p))
const batchSummary=b=>{const list=members(b);return `${new Set(list.map(x=>doc(x.o).phone||doc(x.o).name)).size} customers · ${list.length} parcels · ${kg(sum(list,x=>x.p.weight))}`}
const route=(b)=>`<div class="row route">Guangzhou ${I('ArrowRight')} Windhoek</div>`
function home(){
 const a=all(),ord=db.orders,arrivals=a.filter(x=>stage(x.p)===6),china=a.filter(x=>place(x.p)==='China'),open=ord.filter(o=>!complete(o)),invoice=open.filter(o=>o.invoice&&balance(o)>0),wait=ord.filter(o=>funded(o)&&o.ordered&&remaining(o)),paid=ord.filter(o=>funded(o)&&!o.existing&&!o.ordered)
 const locations=shipmentRows(),moving=locations.filter(x=>x.zone==='transit'),readyRows=locations.filter(x=>x.ready)
 const b=db.batches.filter(b=>!currentStage(b)).sort((a,b)=>a.departure.localeCompare(b.departure))[0],flying=db.batches.filter(movingBatch),todo=tasks()
 return `${boarding(b)}
 <div class="metricgrid">
 ${metric('orders/active','ClipboardList','Active orders',open.length,invoice.length+' awaiting payment',0)}
 ${metric('shipments/china','Warehouse','China warehouse',locations.filter(x=>x.zone==='china').length,wait.length+' orders awaiting items',1)}
 ${metric('shipments/transit','Plane','In transit',moving.length,new Set(moving.map(x=>x.o.id)).size+' customer orders',2)}
 ${metric('shipments/ready','PackageCheck','Ready for collection',readyRows.length,arrivals.filter(x=>db.configured&&age(x.p,true)>db.naFree).length+' overdue',3)}
 </div>
 <div class="split homePanels">${panel(counts('Today’s tasks',todo.length),taskRows(todo.slice(0,5)),link('go:tasks','View all'))}
 <div class="card follow"><div class="head between"><h2>Parcel locations</h2>${link('go:shipments/active','Open orders')}</div>${locationChart(locations)}
 <div class="list queue"><h3>Action needed</h3>${[
 ['orders/open','FileText','Open quotes',open.filter(o=>!o.invoice&&o.raw).length,'honey'],
 ['orders/payment','Wallet','Unpaid invoices',open.filter(o=>o.invoice&&balance(o)>0).length,'orange'],
 ['orders/buy','ShoppingBag','Paid, awaiting purchase',paid.length,'mint'],
 ['warehouse/wait','Package','Awaiting arrival in China',wait.length,'blue'],
 ['warehouse/late','Clock','Overdue collections',arrivals.filter(x=>db.configured&&age(x.p,true)>db.naFree).length,'rose']
 ].map(([to,i,t,n,c])=>btn('go:'+to,'<span class="grow">'+t+'</span><b>'+n+'</b>'+I('ChevronRight'),'','line tap')).join('')}</div></div></div>`
}
function render(){
 const primary=menus.find(m=>m[0]===page),section=primary?page:page==='order'?'orders':['batch','shipment'].includes(page)?'shipments':page==='tasks'?'home':'more'

 const o=order(key),b=batch(key)
 const names={shipment:'Customer shipment',home:'Good '+(+stamp().slice(11,13)<12?'morning':+stamp().slice(11,13)<18?'afternoon':'evening')+', '+db.name.split(' ')[0],order:o?ref(o):'',batch:b?.id,tasks:'Today’s tasks',customers:'Customers',budget:'Budget',finance:'Income and expenses',reports:'Profitability',calculator:'Shipping calculator'}
 const title=names[page]||primary?.[2]||'MIV Shipping'
 const desc={home:date(stamp(),true),orders:'Quotes, invoices and payments',warehouse:'Receipts, storage and collection',shipments:'From Guangzhou to Windhoek',more:'Business tools and settings',order:o?doc(o).name:'',batch:'Guangzhou via Johannesburg to Windhoek',tasks:date(stamp(),true),calculator:'Estimate shipping before creating a quote'}
 const action=['home','orders'].includes(page)?btn('new','New quote','Plus','btn yellow'):page==='shipments'?btn('batchForm','New batch','Plus','btn yellow'):page==='warehouse'?btn('receive','Receive items','Plus','btn yellow'):''
 const heading=`<div class="grow"><h1>${e(title)}</h1>${desc[page]?'<small>'+e(desc[page])+'</small>':''}</div>${action}`
 document.title=title+' · MIV Shipping'
 const views={home,orders,shipment:shipmentDetail,order:()=>o?orderView(o):empty('Order unavailable'),tasks:()=>panel('Open orders',taskRows(tasks())),warehouse,shipments,batch:()=>b?batchView(b):empty('Shipment unavailable'),more,customers,calculator,finance,budget:finance,reports:finance}
 app.innerHTML=`<aside>${brand}<nav aria-label="Main" class="nav">${menus.map(([p,i,t])=>`<a href="#${p}" ${section===p?'aria-current="page" class="active"':''}>${I(i)}${t}</a>`).join('')}</nav><div class="foot row">${I('ShieldCheck')}<div>MIV Shipping<small>Account workspace</small></div></div></aside>
 <main class="main"><div class="frame"><header class="topbar">${brand}<div class="desktop between grow">${heading}</div><div class="row">${btn('go:tasks',tasks().length?'<span class="dot"></span>':'','Bell','circle icon','aria-label="Notifications"')}${btn('settings:account',initials(db.name),'','profile icon','aria-label="Account settings"')}</div></header>
 <div class="stack"><div class="mobile between">${heading}</div>${(views[page]||home)()}</div></div></main>`
 const vf=$('.viewfilter select');if(vf)vf.setAttribute('aria-label','Filter view');const t=$('.tabs .active');if(t)t.parentNode.scrollLeft=t.offsetLeft-t.parentNode.offsetLeft-12
}

function orderRow(o){
 return btn('go:order/'+o.id,`${avatar(doc(o).name,o.id)}<div class="grow"><b>${e(doc(o).name)}</b><small>${ref(o)} · ${service(doc(o))}</small>${orderPreview(o)}</div><div class="end">${pill(...status(o))}<small>${money(price(doc(o)).total+storage(o))}</small></div>${I('ChevronRight')}`,'','line tap')
}
function orderList(){
 const group={active:o=>!complete(o),open:o=>!o.invoice&&o.raw,quotes:o=>!!o.raw,invoices:o=>!!o.invoice,payment:o=>o.invoice&&balance(o)>0,paid:o=>funded(o)&&balance(o)<=0&&!complete(o),done:complete,buy:o=>funded(o)&&!o.existing&&!o.ordered}
 const list=db.orders.filter(o=>(group[key]?.(o)??true)&&match(o))
 if(key==='invoices')return list.map(o=>btn('doc:'+o.id+':Invoice',avatar(o.invoice.name,o.id)+'<div class="grow"><b>'+e(o.invoice.name)+'</b><small>'+inv(o)+' · '+date(o.issued)+'</small></div><div class="end">'+pill(balance(o)>0?'Payment due':'Paid',balance(o)>0?'honey':'mint')+'<small>'+money(o.original.total_cents)+'</small></div>'+I('ChevronRight'),'','line tap')).join('')||empty('No matching invoices')
 if(key==='quotes'){
  list.sort((a,b)=>Number(!!a.invoice)-Number(!!b.invoice))
  return list.map(o=>btn('doc:'+o.id+':Quote',avatar(o.q.name,o.id)+'<div class="grow"><b>'+e(o.q.name)+'</b><small>'+ref(o)+' · '+date(o.created)+'</small></div><div class="end">'+pill(o.invoice?'Invoiced':'Quote',o.invoice?'mint':'honey')+'<small>'+money(price(o.q).total)+'</small></div>'+I('ChevronRight'),'','line tap')).join('')||empty('No matching quotes')
 }
 return list.map(orderRow).join('')||empty('No orders match this view')
}
const match=o=>[billingPhone(o),o.savedOrder?.customer_name,o.supplier,contact(o).name,contact(o).phone,contact(o).address,o.q?.name,o.q?.phone,doc(o).name,doc(o).phone,ref(o),inv(o),...items(o).map(i=>i.name),...o.parcels.map(p=>p.tracking)].join(' ').toLowerCase().includes(term.toLowerCase())
function orders(){
 return `${orderStrip()}<div class="between wrap">${tab([['all','All orders'],['quotes','Quotes'],['invoices','Invoices'],['payment','Awaiting payment'],['paid','Paid'],['done','Completed'],...(['buy','active','open'].includes(key)?[[key,key==='buy'?'To purchase':key==='open'?'Open quotes':'Active']]:[])],key||'all','orders/')}${search('Name, order or item')}</div><section class="card list" id="results">${orderList()}</section>`
}
// Use the same fee rows as the quote PDF and issued invoice. Older combined
// shipping totals have no trustworthy separate fee and must stay as recorded.
function quoteCharges(p){
 if(p.combined)return [['Goods',p.goods],['Shipping and fees',p.total-p.goods]]
 const legs=p.singleLeg?[['China to Namibia',p.cn]]:[['China to South Africa',p.cn],['South Africa to Namibia',p.na]]
 let charges=feeLines(p.alipay)
 if(sum(charges,row=>row[1])!==p.fee)charges=p.fee?[['Alipay fee',p.fee]]:[]
 return [['Goods',p.goods],...legs,...charges,['Administration',p.admin]]
}
function amountRows(q){
 const p=price(q)
 return details([...quoteCharges(p).map(([name,value])=>[name,money(value)]),['Total · '+kg(p.weight),money(p.total),'total']])
}
const itemRows=q=>q.items.map(i=>`<div class="line">${ico('Package','honey')}<div class="grow"><b>${e(i.name)}</b><small>${i.qty} ${i.qty===1?'unit':'units'} · ${i.weight?kg(i.weight*(i.weightType==='line'?1:i.qty)):'Weight on invoice'}${i.cargo?' · '+(i.cargo==='normal'?'Standard':'Battery'):''}</small></div>${q.service==='goods'&&i.price!=null?'<b>¥ '+(i.price*(i.priceType==='line'?1:i.qty)).toFixed(2)+'</b>':''}</div>`).join('')
function activityHistory(o){
 const list=[...(o.raw?[{at:o.created,text:'Quote created'}]:[]),...o.log,...o.payments.map(x=>({at:x.at,text:'Payment · '+money(x.amt)+' · '+x.method}))]
 if(o.savedOrder?.accepted)list.push({at:o.savedOrder.accepted,text:'Order recorded'})
 if(o.issued)list.push({at:o.issued,text:'Invoice issued'})
 if(o.ordered)list.push({at:o.ordered,text:o.invoice.service==='goods'?'Order placed':'Supplier order confirmed'})
 for(const p of o.parcels){
  list.push({at:p.at,text:p.id+' · Received in China'})
  for(const k of saStops){
   const item=saFor(p)?.saEvents?.[k]
   if(item)list.push({at:item.at,text:p.id+' · '+db.milestones[k]})
  }
  if(collectionFor(p))list.push({at:collectionFor(p),text:p.id+' · Collected in South Africa'})
  dates(p).forEach((at,i)=>{if(at)list.push({at,text:p.id+' · '+stages[i]})})
  if(p.notice)list.push({at:p.notice,text:'Collection notice recorded'})
  if(p.handover)list.push({at:p.handover.at,text:p.handover.type+' · '+p.handover.by})
 }
 return list.sort(timeSort).map(x=>`<div class="line">${I('Clock')}<div class="grow">${e(x.text)}</div><small>${dt(x.at)}</small></div>`).join('')
}
function orderView(o){
 const q=doc(o),bal=balance(o)
 return `<div class="between wrap">${back('orders','All orders')}${o.invoice?btn('track:'+o.id,'Customer tracking','Eye'):''}</div>
 <div class="card pad between wrap orderHero">${wave}<div class="row">${avatar(q.name,o.id)}<div class="grow"><h2>${e(q.name)}</h2><small>${billingPhone(o)?e(billingPhone(o))+' · ':''}${service(q)}</small></div></div><div class="actions">${pill(...status(o))}${o.savedOnly?'':nextBtn(o)}</div></div>
 <div class="split"><div class="stack">${panel(counts('Products',totalQty(o)),orderProducts(o),o.savedOnly?'':btn('edit:'+o.id,o.invoice?'Edit invoice':'Edit quote','Pencil','link'))}
 ${o.savedOnly?'':panel('Warehouse & shipping',o.invoice?shipmentSummary(o)+(o.existing?'':o.parcels.map(p=>parcelBlock(o,p)).join('')):empty('Issue an invoice to start tracking','Package'),remaining(o)&&o.ordered?btn('receive:'+o.id,'Receive items','Plus','link'):'')}
 ${panel('Activity history',activityHistory(o))}</div>
 <div class="stack">${orderFacts(o)}${o.savedOnly?'':panel('Documents',documentRows(o))}
 ${panel('Payments',`${details([...orderCharges(o),[o.invoice?'Invoice total':o.savedOnly?'Order total':'Quoted amount',money(price(q).total)],['Storage fees',money(storage(o))],['Payments','− '+money(paid(o))],[bal<0?'Credit':'Outstanding',money(Math.abs(bal)),'total']])}${o.payments.map((p,i)=>`<div class="line">${ico('Check','mint')}<span class="grow">${e(p.method)}<small>${dt(p.at)}</small></span><b>${money(p.amt)}</b></div>`).join('')}<div class="actions sp gap">${o.invoice&&bal>0?btn('pay:'+o.id,'Record payment','Plus'):''}${o.ordered?btn('buy:'+o.id,'Purchase date','CalendarDays'):''}</div>`)}
 </div></div>`
}
function show(title,html,wide=false){
 sheet.className=wide?'wide':''
 sheet.innerHTML=`<div class="dialoghead between"><h2>${e(title)}</h2>${btn('close','','X','icon soft','aria-label="Close"')}</div>`+html
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0
}
const field=(title,name,value='',type='text',other='required',cls='')=>`<label class="${cls}">${e(title)}<input name="${name}" type="${type}" value="${e(value)}" ${other}></label>`
const num=(title,name,v,min=0,step='0.01')=>field(title,name,v,'number',`required min="${min}" step="${step}" inputmode="decimal"`)
const sel=(title,name,v,options,cls='')=>`<label class="${cls}">${e(title)}<select name="${name}" required>${options.map(([val,t])=>`<option value="${e(val)}" ${val==v?'selected':''}>${e(t)}</option>`).join('')}</select></label>`
const dateField=(label,name='at',v=stamp(),min='',max=stamp())=>field(label,name,v,'datetime-local',`required min="${min}" max="${max}"`,'span')
const submit=(text,extra='')=>`<div class="bar actions"><div role="alert" class="error" hidden></div>${extra}<button type="submit" class="btn dark">${e(text)}</button></div>`
function fail(t){const err=$('.error');if(!err)throw Error(t);err.textContent=t;err.hidden=false;return false}
function form(title,body,text,fn,wide=false,extra=''){
 show(title,`<form id="entry"><div class="pad stack">${body}<small>Dates and times use Windhoek time (UTC+2).</small></div>${submit(text,extra)}</form>`,wide)
 const f=$('#entry')
 f.onsubmit=async ev=>{
  ev.preventDefault()
  if(f.busy)return
  f.busy=true
  try{await fn(Object.fromEntries(new FormData(f)),f)}catch(err){fail(err.message)}finally{f.busy=false}
 }
 return f
}
function alipayField(mode,delivery=false){
 const choices=[['freight','3% China freight']]
 if(!delivery)choices.push(['both_3','3% goods + 3% China freight'],['both','2% goods + 3% China freight'])
 return sel('Alipay payment fee','fee',mode,choices)
}
const rateFields=r=>`<div class="fields">${num('N$ per CNY','fx',r.fx,.0001,.0001)}${num('Standard · CNY/kg','normal',r.normal)}${num('Battery · CNY/kg','battery',r.battery)}${num('SA to Namibia · N$/kg','nam',r.nam)}${num('Admin fee (%)','admin',r.admin)}${alipayField(r.fee)}</div>`
const readRates=v=>({fx:+v.fx,normal:+v.normal,battery:+v.battery,nam:+v.nam,admin:+v.admin,fee:v.fee})
function editor(o=null,fromCalc=null){
 if(o?.invoice&&!o.invoice.compatible)return editRecordedInvoice(o)
 const old=o?doc(o):null, q=copy(old||fromCalc||{name:'',phone:'',service:'goods',rates:db.rates,items:[unit()]})
 delete q.recorded
 const locked=!!o?.parcels.length,types=[['unit','Per unit'],['line','Whole line']]
 const review=o&&!o.invoice&&!old.compatible
 const f=form(!o?'New quote':(o.invoice?'Edit invoice ':'Edit quote ')+ref(o||{}),`
 ${review?'<div class="note honey">Saved total '+money(price(old).total)+'. Check the weights and rates before saving. The calculator will replace the previous breakdown.</div>':''}
 <div class="fields">${field('Customer name','customer',q.name,'text','required list="names" maxlength="70"')}<datalist id="names">${db.orders.map(x=>`<option value="${e(doc(x).name)}"></option>`).join('')}</datalist>${field('Phone','phone',q.phone,'tel','required maxlength="32"') }${sel('Service','service',q.service,[['goods','Goods + Delivery'],['delivery','Delivery Only']],'full')}</div>
 <div class="between"><h2>Items</h2>${btn('additem','Add item','Plus','btn yellow')}</div>
 ${locked?'<p class="small">Received items stay linked to their receipts. You can edit their costs and weights.</p>':''}
 ${!o?.invoice?'<details id="importImage" class="formbox"><summary>Import a product screenshot</summary><label>Choose an image to extract item details<input type="file" id="importFile" accept="image/png,image/jpeg,image/webp"></label><small role="status" id="importNote"></small></details>':''}
 <div id="lines" class="stack tight"></div><details class="formbox"><summary>Rates and fees</summary><div class="sp">${rateFields(q.rates)}</div></details><div id="costs"></div>${review?'<label class="row"><input type="checkbox" name="confirmPrice">I approve the change to the saved total.</label>':''}`,o?'Save changes':'Save quote',v=>{
  read()
  if(!q.name||!q.phone||q.items.some(i=>!i.name))return fail('Enter the customer, phone and item names.')
  if(!price(q).total)return fail('Check the rates and amounts.')
  if(o){
   if(review&&price(q).total!==price(old).total&&!f.elements.confirmPrice.checked)return fail('Review the new total and confirm the change.')
   if(q.items.some((i,k)=>positions[k]>=0&&i.qty<received(o,positions[k])))return fail('Quantity cannot be less than the amount received.')
   if(o.invoice){
    if((o.payments.length||locked||o.existing)&&price(q).total!==price(o.invoice).total)return fail('A payment or shipment is already linked. Preserve the issued total.')
    if((locked||o.existing)&&JSON.stringify(q.items.map(i=>[i.name,i.qty]))!==JSON.stringify(o.invoice.items.map(i=>[i.name,i.qty])))return fail('Keep received item names and quantities in their original order.')
    save('Invoice revised','order/'+o.id,()=>updateInvoice(o,q))
   }else save('Quote updated','order/'+o.id,()=>saveQuote({...o,q}))
  }else{
   const raw={id:'q_'+crypto.randomUUID()},id='q'+raw.id,reference=freshRef()
   save('Quote saved','order/'+id,()=>saveQuote({id,q,reference,rev:0,raw}))
  }
 },true,'<div class="grow"><small>Total</small><b id="quoteTotal"></b></div>')
 function read(){
  const v=Object.fromEntries(new FormData(f))
  q.name=v.customer.trim();q.phone=v.phone.trim();q.service=v.service;q.rates=readRates(v);if(q.service==='delivery')q.rates.fee='freight'
  q.items=q.items.map((it,k)=>({source:it.source,name:v['name'+k].trim(),qty:+v['qty'+k],price:+v['price'+k],weight:+v['weight'+k],priceType:v['priceType'+k],weightType:v['weightType'+k],cargo:v['cargo'+k]}))
  return q
 }
 function calc(){
  read()
  $$('.goods').forEach(x=>{x.hidden=q.service==='delivery';x.querySelector('input').required=!x.hidden})
  f.elements.fee.parentElement.hidden=q.service==='delivery'
  $('#costs').innerHTML=amountRows(q);$('#quoteTotal').textContent=money(price(q).total)
 }
 function lines(){
  $('#lines').innerHTML=q.items.map((i,k)=>`<section class="formbox">
  <div class="between gap"><h3>Item ${q.items.length-k}</h3>${q.items.length>1&&(!locked||positions[k]===-1||!received(o,positions[k]))?btn('removeitem:'+k,'Remove','Trash2','link red'):''}</div>
  <div class="fields">${field('Item name','name'+k,i.name,'text','required maxlength="100"','span') }${num('Quantity','qty'+k,i.qty,1,1)}
  ${num('Weight (kg)','weight'+k,i.weight,.001,.001)}${sel('Weight applies to','weightType'+k,i.weightType,types)}
  <div class="goods fields full">${num('Goods price (CNY)','price'+k,i.price)}${sel('Price applies to','priceType'+k,i.priceType,types)}</div>
  ${sel('Cargo','cargo'+k,i.cargo,[['normal','Standard'],['battery','Battery']],'full')}</div></section>`).join('')
  calc()
 }
 let positions=q.items.map((_,k)=>k)
 const upload=f.querySelector('#importFile')
 if(upload)upload.onchange=()=>extractItem(upload,item=>{
  read()
  if(q.items.length===1&&!q.items[0].name&&!q.items[0].weight&&!q.items[0].price)q.items[0]=item
  else{q.items.unshift(item);positions.unshift(-1)}
  lines()
 })
 f.oninput=ev=>{
  if(ev.target.name==='customer'&&!o){
   const x=db.orders.find(x=>doc(x).name===ev.target.value)
   if(x)f.elements.phone.value=doc(x).phone
  }
  calc()
 }
 f.onclick=ev=>{
  const a=ev.target.closest('button')?.dataset.a||''
  if(a==='additem'||a.startsWith('removeitem:')){
   ev.stopPropagation();read()
   if(a==='additem'){q.items.unshift(unit());positions.unshift(-1)}
   else{const k=+a.split(':')[1];q.items.splice(k,1);positions.splice(k,1)}
   lines();const el=f.elements.name0;el.focus();el.scrollIntoView({block:'center'})
  }
 }

 lines()
}
function transact(a,o,k){
 if(a==='issue'&&!o.q.compatible&&!savedQuotePayload(o)){
  show('Review quote','<div class="pad stack"><p>This quote needs its original weight or charges before issuing. Check the calculator against the saved total of '+money(price(o.q).total)+'.</p>'+btn('edit:'+o.id,'Review quote','Pencil','btn yellow')+'</div>');return
 }
 if(a==='issue'&&!o.invoice)form('Issue invoice',`<div><h2>${e(o.q.name)}</h2><small>${ref(o)} · ${service(o.q)}</small></div>${amountRows(o.q)}${field('Invoice date','at',stamp().slice(0,10),'date','required max="'+stamp().slice(0,10)+'"')}<p class="small">The original quote will stay in Documents.</p>`,'Issue invoice',v=>{
  save('Invoice issued','order/'+o.id,()=>issueInvoice(o,v.at))
 })
 if(a==='pay'){
  const invoiceDue=o.original.total_cents-o.nativePaid,max=invoiceDue>0?invoiceDue:balance(o)
  form(invoiceDue>0?'Record payment':'Record storage payment',`<div class="note honey">${e(doc(o).name)} · ${money(max)} outstanding</div><div class="fields">${num('Amount (N$)','amt',max/100,.01)}${sel('Method','method','EFT',[['EFT','EFT'],['Cash','Cash'],['Card','Card']])}</div>${field('Payment reference (optional)','reference','','text','maxlength="65"')}${dateField('Payment received','at',stamp(),o.issued)}`,'Confirm payment',v=>{
   const x={amt:cents(v.amt),at:v.at,method:[v.method,v.reference.trim()].filter(Boolean).join(' · ')}
   if(x.amt>max)return fail('The payment exceeds the outstanding amount.')
   save('Payment recorded','order/'+o.id,()=>recordPayment(o,x))
  })
 }
 if(a==='buy'){
  const delivery=o.invoice.service==='delivery'
  form(delivery?'Supplier order':'Record purchase',`<p>${e(doc(o).name)} · ${ref(o)}</p>${dateField(delivery?'Supplier order confirmed':'Products ordered','at',o.ordered||stamp(),o.issued,o.parcels.map(p=>p.at).sort()[0]||stamp())}${field('Supplier or purchase reference','supplier',o.supplier,'text','maxlength="80"')}`,'Save order',v=>{
   if(sum(o.payments.filter(x=>x.at<=v.at),p=>p.amt)<(o.purchaseTotal??price(doc(o)).total))return fail('Select a time after full payment.')
   o.ordered=v.at;o.supplier=v.supplier;save('Supplier order recorded','order/'+o.id)
  })
 }
}

function warehouse(){
 const loc=key||'china'
 return `${warehouseStrip()}<div class="between wrap">${tab([['china','China'],['wait','Awaiting arrival'],['sa','South Africa'],['na','Namibia'],['ready','Ready for collection'],['late','Overdue']],loc,'warehouse/')}${search('Customer or tracking no.')}</div>
 <div class="between wrap"><div class="small">${loc==='sa'?'South Africa · Warehouse and collection':!db.configured?'Storage fees are off. Set your rates to enable them.':['china','wait'].includes(loc)?'China · '+db.cnFree+' days free, then N$ '+db.cnFee:'Namibia · '+db.naFree+' days free, then N$ '+db.naFee}${db.configured&&loc!=='sa'?' per parcel per day':''}</div>${btn('settings:storage','Storage settings','Settings','link')}</div><div class="grid" id="results">${warehouseList()}</div>`
}
function warehouseList(){
 const loc=key||'china'
 const older=shipmentRows().filter(x=>x.r&&customerSearch(x.o)&&(loc==='ready'?x.ready:loc==='wait'?x.zone==='waiting':x.zone===loc))
 const historyCards=older.map(({o,label,status,at,estimate})=>`<section class="card pad shipCard"><div class="row">${avatar(contact(o).name,o.id)}<div class="grow"><h2>${e(contact(o).name)}</h2><small>${inv(o)} · ${e(label)}</small></div></div><div class="shipBand tile3">${wave}<div><b>${e(status)}</b><small>${dt(at)}</small>${pickupText(estimate)}</div></div>${btn('go:'+shipmentLink(o),'Manage shipment','Plane','btn dark')}</section>`).join('')
 if(loc==='wait')return historyCards+ db.orders.filter(o=>match(o)&&o.ordered&&remaining(o)>0).map(o=>`<div class="card pad"><div class="row gap">${avatar(doc(o).name,o.id)}<div class="grow"><b>${e(doc(o).name)}</b><small>${ref(o)} · ${received(o)} of ${totalQty(o)} received</small></div></div><div class="between">${btn('receive:'+o.id,'Receive items','Plus','btn yellow')}${link('go:order/'+o.id,'Order')}</div></div>`).join('')||empty('All expected items received','Check')
 return historyCards+all().filter(({o,p})=>customerSearch(o)&&(loc==='china'?place(p)==='China':loc==='na'?place(p)==='Namibia':loc==='sa'?stage(p)===2:stage(p)===6&&(loc!=='late'||db.configured&&age(p,true)>db.naFree))).map(({p,o})=>`<section class="card pad">${btn('go:order/'+o.id,`${avatar(doc(o).name,o.id)}<div class="grow"><h2>${e(doc(o).name)}</h2><small>${ref(o)} · ${received(o)}/${totalQty(o)} items received</small></div>${I('ChevronRight')}`,'','row block rowBtn')}${parcelBlock(o,p)}</section>`).join('')||empty('No parcels in this view','Boxes')
}
function parcelBlock(o,p){
 const na=stage(p)>=4,china=stage(p)<1,late=db.configured&&age(p,na)>(na?db.naFree:db.cnFree),done=p.handover,id=o.id+':'+p.id
 const label=done?done.type:stage(p)===2&&batchSaStatus(saFor(p))?batchSaStatus(saFor(p)).status:stage(p)===-1?late?'Storage review':remaining(o)?'Awaiting items':'Ready to ship':states[stage(p)]
 return `<div class="separate sp"><div class="between gap sp wrap"><h3>${p.id} · ${kg(p.weight)}</h3>${pill(label,done?'mint':late?'orange':china?'honey':'blue')}</div>
 <div class="row">${p.photo?btn('photo:'+id,`<img class="photo" src="${e(p.photo)}" alt="View parcel photograph">`):''}<div class="grow"><b>${p.qty.map((n,k)=>n?n+' × '+e(items(o)[k].name):'').filter(Boolean).join(', ')}</b><small>${e(p.tracking)} · ${dt(p.at)}</small>
 <small>${na?'Windhoek · '+e(p.bin||'No shelf assigned'):china?'Guangzhou · '+e(p.loc):stage(p)===2?'South Africa':'In transit'}${na||china?' · '+age(p,na)+' days stored':''}</small></div></div>
 ${p.notes?`<div class="note orange sp">${e(p.notes)}</div>`:''}
 ${p.batch?`<div class="between sp">${link('go:batch/'+p.batch,p.batch)}${p.dates?pill('Separate updates','lilac'):''}</div>`:''}
 ${shelfMeter(p)}<div class="between sp small wrap"><span>Storage · ${money(p.finalFee??fees(p))}</span>${na?'Balance · '+money(balance(o)):''}</div>
 ${p.notice?`<small>Notice recorded · ${dt(p.notice)}</small>`:''}
 ${done?`<div class="note mint sp">${e(done.type)} · ${dt(done.at)}<br>${e(done.by)} · ${e(done.proof)}${done.photo?btn('proof:'+id,'View proof','Image','link'):''}</div>`:''}
 <div class="actions sp gap">${china?btn('assign:'+id,p.batch?'Reassign':'Assign shipment','Plane','btn yellow'):''}
 ${!done&&na?btn('bin:'+id,'Storage location','MapPin'):''}
 ${stage(p)===6?btn('notice:'+id,p.notice?'Notice details':'Notify customer','MessageCircle')+(balance(o)>0?btn('pay:'+o.id,'Record payment','','btn yellow'):btn('handover:'+id,'Handover','','btn yellow')):''}
 ${done?btn('handover:'+id,'Edit handover','Pencil'):''}
 ${!done?btn('receive:'+id,'Edit receipt','Pencil','link'):''}
 ${p.batch&&!done?btn('exception:'+id,'Parcel exception','Route','link'):''}</div></div>`
}
async function photo(file,old){
 if(!file?.size)return old||''
 if(!file.type.startsWith('image/'))throw Error('Select a photo.')
 const bitmap=await createImageBitmap(file),c=document.createElement('canvas'),s=Math.min(1,850/Math.max(bitmap.width,bitmap.height))
 c.width=bitmap.width*s;c.height=bitmap.height*s;c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close()
 return c.toDataURL('image/jpeg',.72)
}
function receipt(o,p){
 if(!o){
  const list=db.orders.filter(o=>o.ordered&&remaining(o))
  show('Receive items',`<div class="list">${list.map(x=>btn('receive:'+x.id,`${avatar(doc(x).name,x.id)}<div class="grow"><b>${e(doc(x).name)}</b><small>${ref(x)} · ${remaining(x)} outstanding</small></div>${I('ChevronRight')}`,'','line tap')).join('')||empty('No outstanding items')}</div>`)
  return
 }
 const max=items(o).map((i,k)=>i.qty-received(o,k)+(p?.qty[k]||0))
 form(p?'Edit receipt':'Receive in China',`<div><h2>${e(doc(o).name)}</h2><small>${ref(o)} · ${remaining(o)} units outstanding</small></div>
 <div class="fields">${items(o).map((i,k)=>field(i.name+' · up to '+max[k],'q'+k,p?.qty[k]??max[k],'number',`required min="0" max="${max[k]}" step="1"`)).join('')}</div>
 <div class="fields">${dateField('Actual arrival','at',p?.at||stamp(),o.ordered,p?dates(p)[0]||stamp():stamp())}${field('Supplier tracking number','tracking',p?.tracking)}${num('Actual weight (kg)','weight',p?.weight||'',.001,.001)}${field('Shelf or bin','loc',p?.loc)}</div>
 ${field('Damage or missing items (optional)','notes',p?.notes,'text','maxlength="300"') }
 ${field('Parcel photo (optional)','photo','','file','accept="image/*"')}
 <p class="small">Enter only the quantities in this parcel. Any missing units stay under Awaiting arrival.</p>`,'Save receipt',async v=>{
  const qty=items(o).map((_,k)=>+v['q'+k])
  if(!qty.some(Boolean))return fail('Enter at least one received item.')
  if(!v.loc.trim()||!v.tracking.trim())return fail('Enter the bin and supplier reference.')
  const data={qty,at:v.at,tracking:v.tracking.trim(),weight:+v.weight,loc:v.loc.trim(),notes:v.notes,photo:await photo(v.photo,p?.photo)}
  if(p){Object.assign(p,data);log(o,'Receipt corrected · '+p.id)}
  else o.parcels.push({...data,id:'P'+o.id+'-'+(o.parcels.length+1),batch:''})
  save('Warehouse receipt saved','order/'+o.id)
 },true)
}
function assign(o,p){
 const pending=o.parcels.filter(x=>!x.batch),available=db.batches.filter(b=>currentStage(b)===0)
 if(!available.length){show('Assign shipment',`<div class="pad stack">Create a shipment before allocating parcels.${btn('batchForm','New batch','Plus','btn yellow')}</div>`);return}
 form('Assign shipment',`<p>${e(doc(o).name)} · ${ref(o)}</p>
 ${sel('Shipment','batch',p?.batch,available.map(b=>[b.id,b.id+' · '+date(b.departure)]).concat(p?.batch?[['none','Remove from shipment']]:[]))}
 ${(p?[p]:pending).map(x=>`<label class="row"><input type="checkbox" name="${x.id}" checked>${x.id} · ${e(x.tracking)} · ${kg(x.weight)}</label>`).join('')}
 <div class="formbox"><label class="row"><input type="checkbox" name="repack" value="${stamp()}">Update packing to now if the parcel arrived after packing</label></div>
 <p class="small">Select the parcels travelling together. Unchecked parcels stay where they are.</p>`,'Save allocation',v=>{
  const list=(p?[p]:pending).filter(x=>v[x.id]),b=batch(v.batch)
  if(!list.length)return fail('Select a parcel.')
  if(b&&list.some(x=>x.at>b.dates[0])){
   if(!v.repack)return fail('This parcel arrived after packing. Confirm the updated packing time below.')
   if(list.some(x=>x.at>v.repack))return fail('Packing must follow the arrival time.')
   b.dates[0]=v.repack
  }
  for(const x of list){x.batch=b?.id||'';clearSeparateDates(x);log(o,x.id+(b?' assigned to '+b.id:' returned to storage'))}
  save('Allocation updated','order/'+o.id)
 })
}
function handover(o,p){
 if(!p)p=o.parcels.find(x=>stage(x)===6)
 if(!p||balance(o)>0){nav('order/'+o.id);return}
 const h=p.handover
 form('Proof of handover',`<div class="note mint">${e(doc(o).name)} · ${p.id} · Paid</div>${sel('Method','type',h?.type,[['Collected','Collected'],['Delivered','Local delivery']])}${dateField('Actual handover','at',h?.at||stamp(),p.notice||dates(p)[6])}${field('Received by','by',h?.by||contact(o).name)}${field('Signature or delivery reference','proof',h?.proof)}${field('Proof photo (optional)','photo','','file','accept="image/*"')}`,'Confirm handover',async v=>{
  const x={at:v.at,type:v.type,by:v.by,proof:v.proof,photo:await photo(v.photo,h?.photo)}
  const cost=fees({...p,handover:x})
  if(balance(o)+cost-(p.finalFee??fees(p))>0)return fail('There are outstanding storage charges.')
  p.handover=x;p.finalFee=cost;save('Handover recorded','order/'+o.id)
 })
}
function notice(o,p){
 const message=`Hi ${contact(o).name}, your parcel ${p.id} for ${ref(o)} is ready for collection in ${db.city}. Balance due is ${money(balance(o))}.`
 form('Collection notice',`<div class="note honey">Copy the message to send it, then record when you contacted the customer.</div><label>Message<textarea rows="4" name="message">${e(p.message||message)}</textarea></label>${btn('copy','Copy message','Copy') }${dateField('Contacted customer','at',p.notice||stamp(),dates(p)[6])}`,'Record notification',v=>{p.notice=v.at;p.message=v.message;save('Contact recorded. No message was sent.')})
}

function batchCards(batches){
 return batches.map(b=>{
 const i=currentStage(b)
 return btn('go:batch/'+b.id,`<div class="between wrap"><h2>${b.id}</h2>${pill(states[i],i===6?'mint':i?'blue':'honey')}</div><div class="airstrip tile${i===0?0:i>=6?3:2}">${wave}${stageRoute(i)}</div><small>${batchSummary(b)}</small><div class="between sp small"><span>${i?'Latest · '+dt(b.dates[i]):'Departs · '+dt(b.departure)}</span>${I('ChevronRight')}</div>`,'','card pad tap')
 }).join('')
}
function timeline(rows,edit,collection=-1,scope='',last=-1){
 const index=rows.findLastIndex(r=>r[1])
 return `<div class="timeline">${rows.map(([label,at,hint,k],i)=>{
  const enabled=i<=index+1||collection>=0&&i===collection+1
  const canRemove=at&&scope&&(typeof k==='string'||k===last&&k>1&&k<6&&(k!==2||collection===3&&!rows[3][1]))
  return `<div class="event ${at?'done':i===index+1?'now':'next'}"><span class="pin">${at?I('Check'):i===index+1?I('Clock'):''}</span><div class="between"><div class="grow"><b>${e(label)}</b><small>${at?dt(at):e(hint||'Pending')}</small></div><div class="updateActions">${enabled?btn(edit+':'+k,at?'Edit':'Record',at?'Pencil':'Plus','link'):''}${canRemove?removeButton('dropBatch:'+scope+':'+k,label):''}</div></div></div>`
 }).join('')}</div>`
}
function batchView(b){
 const list=members(b),s=currentStage(b)
 return `<div class="between wrap">${back('shipments/batches','Shipment batches')}${btn('batchForm:'+b.id,'Edit shipment','Pencil')}</div>
 <div class="card pad"><div class="between wrap"><div class="row">${ico('Plane','blue')}<div class="grow">${route(b)}<small>${batchSummary(b)}</small></div></div>${pill(states[s],s?'mint':'honey')}</div><div class="airstrip tile2">${wave}${stageRoute(s)}</div>
 <div class="between wrap">${[['Departure',dt(b.departure)],['Expected in South Africa',dt(b.sa)],['Expected in Namibia',dt(b.na)],['Freight expense',money(b.cost)]].map(([l,v])=>`<div><small>${l}</small><h3>${v}</h3></div>`).join('')}</div></div>
 <div class="split">${panel(counts('Parcels',list.length),list.map(({p,o})=>`<div class="line">${avatar(doc(o).name,o.id)}${btn('go:'+shipmentLink(o),`<b>${e(contact(o).name)}</b><small>${p.id} · ${kg(p.weight)} · ${p.handover?p.handover.type:states[stage(p)]}</small>`,'','grow')}<div class="end">${!p.handover?btn('exception:'+o.id+':'+p.id,p.dates?'Separate updates':'Exception','Route','link'):pill('Complete','mint')}</div></div>`).join('')||empty('Add parcels from the China warehouse'),!s?btn('allocate:'+b.id,'Add parcels','Plus','link'):'')}
 <div class="card pad stack"><h2>Shipment progress</h2>${shipmentTimeline(b,'event:'+b.id)}<small>Updates apply to every linked parcel except those with separate updates.</small></div></div>`
}
function batchForm(b){
 const year=stamp().slice(0,4),id=b?.id||'MIV-'+year+'-'+String(1+Math.max(0,...db.batches.filter(x=>x.id.startsWith('MIV-'+year)).map(x=>+x.id.split('-')[2]))).padStart(3,'0')
 form(b?'Edit shipment':'New shipment',`<div><h2>${id}</h2>${route()}</div><div class="fields">${!b?dateField('Packed in China','packed'):''}${dateField('Planned departure','departure',b?.departure||stamp(1),'','') }${dateField('Expected in South Africa','sa',b?.sa||stamp(3),'','') }${dateField('Expected in Namibia','na',b?.na||stamp(6),'','') }${num('Freight expense (N$)','cost',(b?.cost||0)/100)}</div>`,b?'Save shipment':'Create shipment',v=>{
  if(v.departure>v.sa||v.sa>v.na)return fail('Check the sequence of expected dates.')
  const data={id,departure:v.departure,sa:v.sa,na:v.na,cost:cents(v.cost)}
  if(b)Object.assign(b,data);else db.batches.unshift({...data,dates:[v.packed,'','','','','','']})
  save('Shipment saved','batch/'+id)
 })
}
function allocate(b){
 if(currentStage(b))return
 const list=all().filter(x=>!x.p.batch)
 if(!list.length)return show('Add parcels',`<div class="pad stack">${empty('No unassigned parcels in China') }${btn('go:warehouse/china','Open warehouse','Warehouse')}</div>`)
 form('Add parcels to '+b.id,list.map(({o,p})=>`<label class="row"><input type="checkbox" name="${p.id}"><span>${e(doc(o).name)} · ${p.id}<small>${kg(p.weight)} · Received ${dt(p.at)}</small></span></label>`).join(''),'Assign selected parcels',v=>{
  const selected=list.filter(x=>v[x.p.id])
  if(!selected.length)return fail('Choose at least one parcel.')
  if(selected.some(x=>x.p.at>b.dates[0]))return fail('A parcel arrived after packing. Correct the packing time or use another shipment.')
  selected.forEach(({o,p})=>{p.batch=b.id;log(o,p.id+' assigned to '+b.id)});save('Parcels assigned')
 })
}
function changeEvent(b,i,p=null){
 const list=p?[{p}]:members(b).filter(x=>!x.p.dates),d=p?dates(p):b.dates
 const picked=p?collectionFor(p):b.saCollection
 const min=i===3&&picked?picked:d[i-1]||list.map(x=>x.p.at).sort().pop()||'',max=i===2&&picked?picked:d[i+1]||list.flatMap(x=>[x.p.notice,x.p.handover?.at]).filter(Boolean).sort()[0]||stamp()
 form(stages[i],`<div class="note mint">${p?'Only '+p.id+' will change.':b.id+' · '+list.length+' parcels will update together.'}</div>${actualField(d[i],min,max)}<small>${min?'After '+dt(min)+' · ':''}Until ${dt(max)}</small>`,'Save update',v=>{
  const next=[...d];next[i]=v.at
  if(!list.length&&!p&&i>0&&!members(b).length)return fail('Add parcels before dispatch.')
  if(list.some(({p:x})=>x.handover&&fees({...x,dates:next})!==x.finalFee))return fail('This correction changes a completed parcel’s storage fee.')
  if(p){separateParcel(p);p.dates=next}else b.dates=next
  if(d[i])for(const entry of list)log(orderFor(entry.p),entry.p.id+' · '+stages[i]+' corrected from '+dt(d[i]))
  save('Tracking updated')

 })
}
const orderFor=p=>db.orders.find(o=>o.parcels.includes(p))
function exception(o,p){
 const d=dates(p),b=batch(p.batch)
 show('Parcel '+p.id,`<div class="pad stack"><div class="note honey">${p.dates?'This parcel has separate updates. Batch changes will skip it.':'Hold this parcel at its current step or record a separate update. The rest of the shipment continues together.'}</div>
 ${shipmentTimeline(saFor(p),'parcelEvent:'+p.id)}
 <div class="actions">${p.dates?btn('sync:'+o.id+':'+p.id,'Rejoin batch timeline','RefreshCw'):btn('hold:'+o.id+':'+p.id,'Hold here','Clock','btn yellow') }
 ${stage(p)<1?btn('assign:'+o.id+':'+p.id,'Change shipment','Plane'):''}</div></div>`)
}
function more(){
 const tools=[['budget','Wallet','Budget','Monthly targets and spending'],['customers','Users','Customers','Contact details and orders'],['calculator','Calculator','Shipping calculator','Estimate delivery costs'],['finance','Banknote','Income and expenses','Payments and costs'],['reports','ChartColumnIncreasing','Reports and profitability','Monthly cash flow and margins'],['settings:exchange','ArrowRightLeft','Exchange rates','Convert CNY to N$'],['settings:rates','Plane','Shipping rates','Freight and handling fees'],['settings:storage','Warehouse','Storage settings','Free days and daily charges'],['settings:account','CircleUserRound','Account settings','Name and collection city']]
 return `<div class="tools">${tools.map(([to,i,t,h],k)=>btn(to.includes(':')?to:'go:'+to,ico(i,palette[k%4])+`<span class="grow"><b>${t}</b><small>${h}</small></span>`+I('ChevronRight'),'','tool row tile'+(k%4))).join('')}</div><div class="card pad actions">${btn('bankSettings','Banking details')}${btn('quoteSettings','Quote settings')}<a href="/?classic=1#orders" class="btn">Payment records</a>${btn('import','Import items')}${btn('go:shipments','Customer shipments')}<a class="btn" href="/tracking" target="_blank" rel="noopener">Customer tracking</a><form action="/logout.php" method="post"><input type="hidden" name="csrf" value="${e(token)}"><button class="btn">Sign out</button></form></div>`
}
function customerList(){
 const grouped=new Map()
 for(const o of db.orders.filter(match)){const k=billingPhone(o)||o.id;if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(o)}
 return [...grouped.values()].map(list=>{const o=list[0];return `<div class="card pad"><div class="row">${avatar(doc(o).name,o.id)}<div class="grow"><h2>${e(doc(o).name)}</h2><small>${e(billingPhone(o))}</small></div>${btn('new:'+o.id,'Quote','Plus','link')}</div><div class="sp separate">${list.map(orderRow).join('')}</div></div>`}).join('')||empty('No matching customers')
}
function customers(){return `<div class="between wrap">${back('more','More')}${search('Find a customer')}</div><div class="grid" id="results">${customerList()}</div>`}
function calculator(){
 return `${back('more','More')}<div class="split"><form id="calc" class="card pad stack"><h2>Delivery estimate</h2><div class="fields">${num('Weight (kg)','weight',1,.001,.001)}${sel('Cargo','cargo','normal',[['normal','Standard'],['battery','Battery']])}</div>${rateFields(db.rates)}<button class="btn yellow">Use in a quote</button></form><section class="card pad stack"><h2>Cost breakdown</h2><div id="estimate">${amountRows(calcQuote())}</div></section></div>`
}
function calcQuote(){
 const v=$('#calc')?Object.fromEntries(new FormData($('#calc'))):{...db.rates,weight:1,cargo:'normal'}
 return {name:'',phone:'',service:'delivery',items:[unit('Parcel',1,+v.weight,0,v.cargo)],rates:readRates(v)}
}
function settings(k){
 const storage=k==='storage',rate=k==='rates',fx=k==='exchange'
 const body=storage?`<h3>China warehouse</h3><div class="fields">${num('Free days','cnFree',db.cnFree,0,1)}${num('N$ per parcel per day','cnFee',db.cnFee)}</div><h3>Namibia storage</h3><div class="fields">${num('Free days','naFree',db.naFree,0,1)}${num('N$ per parcel per day','naFee',db.naFee)}</div><small>Fees apply from arrival until departure or handover. Changes recalculate all open parcels and preserve completed fees.</small>`:rate?rateFields(db.rates):fx?num('N$ per CNY','fx',db.rates.fx,.0001,.0001):field('Your name','name',db.name,'text','required maxlength="45"')+field('Collection city','city',db.city,'text','required maxlength="45"')
 form(({storage:'Storage settings',rates:'Shipping rates',exchange:'Exchange rate',account:'Account settings'})[k],body+(rate||fx?'<small>Only new quotes use these settings. Each saved quote keeps its own rates.</small>':''),'Save settings',v=>{
  if(storage){db.configured=true;for(const k in v)db[k]=+v[k]}
  else if(rate)db.rates=readRates(v)
  else if(fx)db.rates.fx=+v.fx
  else{if(!v.name.trim()||!v.city.trim())return fail('Both fields are required.');db.name=v.name.trim();db.city=v.city.trim()}
  save('Settings saved','',rate||fx?saveRates:null)
 })
}
function ledger(){
 return [...db.ledger,...db.orders.flatMap(o=>o.payments.map(p=>({...p,type:'Income',note:doc(o).name+' · '+ref(o),go:'go:order/'+o.id}))),...db.batches.filter(b=>b.cost).map(b=>({type:'Freight',at:b.dates[1]||b.departure,amt:b.cost,note:b.id,go:'go:batch/'+b.id}))].filter(x=>x.at.startsWith(month)).sort(timeSort)
}
function finance(){
 const list=ledger(),total=t=>sum(list.filter(x=>x.type===t),x=>x.amt),income=total('Income'),spend=sum(list.filter(x=>x.type!=='Income'),x=>x.amt),budget=sum(Object.values(db.limits),x=>x*100)
 const head=`<div class="between wrap">${back('more','More')}<div class="actions"><input type="month" aria-label="Reporting month" style="width:auto" id="month" value="${month}">${btn('movement','Add entry','Plus','btn yellow')}</div></div>`
 const stats=`<div class="ticket">${wave}<div class="eyebrow">${page==='budget'?'Budget remaining':'Net cash flow'}</div><h1>${money(page==='budget'?budget-spend:income-spend)}</h1><div class="row wrap"><b>${page==='budget'?'Budget '+money(budget):'Income '+money(income)}</b> · Expenses ${money(spend)}</div></div>`
 const entries=panel('Transactions',list.map(x=>btn(x.go||'movement:'+x.id,`${ico(x.type==='Income'?'ArrowDownLeft':'ArrowUpRight',x.type==='Income'?'mint':'orange')}<div class="grow"><b>${e(x.note)}</b><small>${date(x.at)} · ${x.type}</small></div><b>${x.type==='Income'?'+':'−'}${money(x.amt)}</b>`,'','line tap')).join('')||empty('No transactions this month'))
 const reports=panel('Cash basis estimate',details([['Payments and income',money(income)],...Object.keys(db.limits).map(k=>[k,money(total(k))]),['Net income',money(income-spend),'total'],['Margin',income?((income-spend)*100/income).toFixed(1)+'%':'—']])+'<p class="small gap sp">Based on recorded income and expenses. Enter supplier costs under Purchases. Freight is recorded in the shipment’s departure month.</p>')
 if(page==='budget')return head+budgetColumns(total,income,spend,budget)+entries
 return head+stats+`<div class="grid">${page==='reports'?reports:entries}${page==='finance'?reports:entries}</div>`
}
function movement(id){
 const x=db.ledger.find(y=>y.id===id)
 form('Income or expense',`${sel('Category','type',x?.type||(id==='income'?'Income':id==='expense'?'Operations':''),['Income',...Object.keys(db.limits)].map(k=>[k,k]))}${field('Description','note',x?.note)}${num('Amount (N$)','amt',x?x.amt/100:'',.01)}${dateField('Date and time','at',x?.at||stamp())}<small>Invoice payments and shipment freight are added automatically. Enter other activity here.</small>`,'Save entry',v=>{
  const entry={note:v.note,amt:cents(v.amt),at:v.at,type:v.type}
  if(x)Object.assign(x,entry);else db.ledger.push({...entry,id:uid()})
  month=v.at.slice(0,7);save()
 })
}
function click(a){
 if(a==='reload'){location.reload();return}
 if(busy||!ready)return
 const [op,id,k]=a.split(':'),o=order(id),b=batch(id),p=o?.parcels.find(x=>x.id===k)
 switch(op){
 case 'go':nav(id);break
 case 'close':sheet.close();break
 case 'import':editor();$('#importImage').open=true;$('#importImage').scrollIntoView({block:'center'});break
 case 'bankSettings':bankSettings();break
 case 'quoteSettings':quoteSettings();break
 case 'new':editor(null,o?{...copy(doc(o)),phone:billingPhone(o),rates:copy(db.rates),items:[unit()]}:null);break
 case 'edit':editor(o);break
 case 'issue':case 'pay':case 'buy':transact(op,o,k);break
 case 'doc':documentView(o,k);break
 case 'docInvoice':documentView(o,'Invoice');break
 case 'download':case 'pdf':case 'share':exportDocument(o,k,op==='share');break
 case 'rename':{
  const customer=$('#entry [name=customer]').value.trim()
  if(!customer)return fail('Enter a billing name.')
  save('Billing name saved','order/'+o.id,()=>request('/api.php',{action:'invoice_rename',invoice_id:o.original.id,revision:o.original.revision||0,request_id:crypto.randomUUID(),customer}));break
 }
 case 'print':window.print();break
 case 'track':trackingLookup(o);break
 case 'manage':nav(shipmentLink(o));break
 default:shippingAction(op,o,op==='when'?id:k,a.split(':')[3]);break
 case 'receive':receipt(o,p);break
 case 'assign':assign(o,p);break
 case 'notice':notice(o,p);break
 case 'handover':handover(o,p);break
 case 'bin':form('Namibia storage',field('Shelf or bin','bin',p.bin),'Save location',v=>{p.bin=v.bin;save()});break
 case 'photo':case 'proof':show('Parcel photograph',`<img class="block" alt="Parcel" src="${e(op==='photo'?p.photo:p.handover.photo)}">`);break
 case 'copy':{
  const t=sheet.querySelector('textarea');t.select()
  const ok=document.execCommand('copy')
  sheet.querySelector('[data-a=copy]').textContent=ok?'Copied':'Select and copy the message'
  break
 }
 case 'batchForm':batchForm(b);break
 case 'allocate':allocate(b);break
 case 'dropBatch':{
  const individual=id==='parcel',x=individual?all().find(y=>y.p.id===k)?.p:batch(k)
  if(x)batchSaEvent(x,individual,a.split(':')[3],true)
  break
 }
 case 'event':if(saStops.includes(k))batchSaEvent(b,false,k);else if(k==='sa')collectionEvent(b,false);else changeEvent(b,+k);break
 case 'progress':{
  const x=o.parcels.find(x=>stage(x)<6)
  if(x.dates)exception(o,x);else nav('batch/'+x.batch)
  break
 }
 case 'parcelEvent':{const x=all().find(y=>y.p.id===id);if(saStops.includes(k))batchSaEvent(x.p,true,k);else if(k==='sa')collectionEvent(x.p,true);else changeEvent(batch(x.p.batch),+k,x.p);break}
 case 'exception':exception(o,p);break
 case 'hold':separateParcel(p);log(o,p.id+' held separately');save('Parcel held at its current step');break
 case 'sync':{
  if(batch(p.batch).dates[0]<p.at||p.notice&&(!batch(p.batch).dates[6]||batch(p.batch).dates[6]>p.notice)){show('Check dates','<p class="pad">The batch dates conflict with this parcel’s history.</p>');break}
  form('Rejoin shipment','Replace this parcel’s separate dates with the current batch timeline?','Rejoin shipment',()=>{clearSeparateDates(p);log(o,p.id+' rejoined shipment');save()});break
 }
 case 'settings':settings(id);break
 case 'movement':movement(id);break
 case 'limits':form('Monthly budget',Object.entries(db.limits).map(([k,n])=>num(k+' (N$)',k,n)).join('')+'<small>These monthly limits repeat each month.</small>','Save budget',v=>{for(const k in v)db.limits[k]=+v[k];save()});break

 }
}
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-a]');if(b)click(b.dataset.a)})
document.addEventListener('input',ev=>{
 const t=ev.target
 if(t.id==='search'){term=t.value;$('#results').innerHTML=(page==='shipments'?shipmentList:page==='warehouse'?warehouseList:page==='customers'?customerList:orderList)()}
 if(t.closest('#calc'))$('#estimate').innerHTML=amountRows(calcQuote())
})
document.addEventListener('change',ev=>{if(ev.target.name==='chart'){budgetMode=ev.target.value;render()}if(ev.target.name==='viewFilter')nav(ev.target.value);if(ev.target.id==='month'&&ev.target.value){month=ev.target.value;render()}})
document.addEventListener('submit',ev=>{if(ev.target.id==='calc'){ev.preventDefault();editor(null,calcQuote())}})
start()
