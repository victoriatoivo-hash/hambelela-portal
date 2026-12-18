// Use the current shipping records, invoice revisions and confirmed receipt ledger.
const owner=Number(document.body.dataset.owner), token=document.body.dataset.csrf
let workspace, settingsRecord, accountSettings={}, busy=false, ready=false
const current=()=>stamp(),decimal=n=>(n/100).toFixed(2)
function blankQuote(){return {items:[],service:'goods',rates:{...defaultRates}}}
/*PLANNER_CONVERTERS*/
function dateTime(value){
 if(!value)return ''
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value+'T00:00'
 if(!Number.isFinite(Date.parse(value)))return ''
 return new Date(Date.parse(value)+7200000).toISOString().slice(0,16)
}
function stateFor(o){
 return {ordered:o.ordered,supplier:o.supplier,log:o.log,parcels:o.parcels,storagePaid:o.storagePaid||[]}
}
async function loadAccount(){
 const [sync,list,state,ws]=await Promise.all([request('/api.php?mode=shipping_sync'),request('/api.php?mode=invoice_list'),request('/planner-state.php'),request('/studio-state.php')])
 if(sync.owner!==owner||ws.owner!==owner)throw Error('Please refresh after signing in again.')
 settingsRecord=sync.records.find(r=>r.key==='settings')
 accountSettings=settingsRecord?.value||{}
 const deleted=new Set(sync.records.filter(r=>!r.value).map(r=>r.key))
 const rows=sync.records.filter(r=>r.key.startsWith('quote:')&&Array.isArray(r.value?.items))
 const refs=new Set(rows.map(r=>r.value.reference))
 for(const q of state.orders)if(q?.id&&q.reference&&Array.isArray(q.items)&&Number.isFinite(Number(q.total))&&!deleted.has('quote:'+q.id)&&!refs.has(q.reference)){
  rows.push({key:'quote:'+q.id,rev:0,value:q});refs.add(q.reference)
 }
 const extra=ws.data||{}
 const orders=rows.map(({value:q,rev})=>{
  const id='q'+encodeURIComponent(q.id)
  return {id,q:readQuote(q),raw:q,reference:q.reference||q.id,rev,created:dateTime(q.createdAt)||'',payments:[],parcels:[],log:[]}
 })
 for(const i of list.invoices){
  const matches=orders.filter(o=>!o.invoice&&i.source_reference&&o.reference===i.source_reference)
  let o=matches.length===1?matches[0]:null
  if(!o){
   o={id:'i'+i.id,reference:i.source_reference||i.number,created:i.issued_on+'T00:00',payments:[],parcels:[],log:[]}
   orders.push(o)
  }
  const t=state.invoices[i.id]||{}, saved=extra.orders?.[i.id]
  o.invoice=invoiceDoc(i,o.q)
  o.invoice.compatible=!!o.invoice.compatible
  o.invoice.recorded={singleLeg:i.freight_sa_nam_cents==null,weight:+i.weight,kg:+i.weight,goods:i.products_cents,cn:i.freight_china_sa_cents??i.freight_cents,na:i.freight_sa_nam_cents??0,alipay:{mode:i.alipay_mode,goods:i.alipay_goods_cents,freight:i.alipay_freight_cents},fee:i.alipay_cents||0,admin:i.admin_cents,total:i.total_cents}
  o.original=i;o.issued=i.issued_on+'T00:00';o.number=i.number;o.nativePaid=t.paid||0
  o.routes=t.routes||[]
  o.receiving=t.receiving
  o.receivedCount=t.receiving?.received??t.received??0
  o.trackerVersion=t.version
  o.paidOn=t.paidOn
  o.enabled=t.enabled;o.confirmed=t.confirmed;o.delivered=!!t.delivered
  o.payments=(t.receipts||[]).map(r=>({at:String(r.paid_at).replace(' ','T').slice(0,16),amt:cents(r.amount),method:[r.method,r.note].filter(Boolean).join(' · ')||'Payment'}))
  const extraPaid=o.nativePaid-paid(o)
  if(extraPaid>0)o.payments.push({amt:extraPaid,method:'Previously confirmed',at:t.paidOn||o.issued})
  if(saved){
   Object.assign(o,saved)
   o.payments.push(...(saved.storagePaid||[]))
  }else if(t.inProgress||t.events?.length||t.delivered||o.receivedCount||o.routes.length>1||o.routes.some(r=>r.hasActivity||r.ship_on||r.eta_sa||r.eta_na||r.delay)){
   o.existing=true
   o.log=(t.events||[]).map(x=>({at:x.when,text:x.parcel+' · '+x.name}))
  }
 }
 populateOrderDetails(orders,state,deleted)
 orders.sort((a,b)=>(b.issued||b.created).localeCompare(a.issued||a.created))
 workspace=ws
 return {contacts:{...extra.contacts},milestones:state.stages||{},bank:list.bank||{},name:extra.name||ws.name||'MIV',city:extra.city||'Windhoek',rates:{...storedRates(accountSettings),fee:accountSettings.fee||'freight'},
  orders,batches:extra.batches||[],ledger:extra.ledger||[],limits:extra.limits||{Freight:0,Purchases:0,Operations:0},
  cnFree:extra.cnFree??0,naFree:extra.naFree??0,cnFee:extra.cnFee??0,naFee:extra.naFee??0,configured:!!extra.configured}
}
async function saveWorkspace(operation){
 const {name,city,orders,batches,ledger,limits,naFree,cnFree,naFee,cnFee,configured}=db
 const data={contacts:db.contacts,name,city,batches,ledger,limits,naFree,cnFree,naFee,cnFee,configured,orders:Object.fromEntries(orders.filter(o=>o.original&&o.ordered&&!o.existing).map(o=>[o.original.id,stateFor(o)]))}
 await request('/studio-state.php',{owner,revision:workspace.revision,operation,data})
}
function saveRates(extra={}){
 const r=db.rates
 return request('/api.php',{action:'shipping_sync',key:'settings',rev:settingsRecord?.rev||0,owner,value:{...accountSettings,normalRate:r.normal,batteryRate:r.battery,fxRate:r.fx,namRate:r.nam,adminRate:r.admin,fee:r.fee,...extra}})
}
function saveQuote(o){
 return request('/api.php',{action:'shipping_sync',owner,key:'quote:'+o.raw.id,rev:o.rev,value:pack(o.q,o.raw.id,o.reference,o.raw)})
}
async function issueInvoice(o,at){
 if(!o.rev)await request('/api.php',{action:'shipping_sync',owner,key:'quote:'+o.raw.id,rev:0,value:o.raw})
 await request('/api.php',{action:'invoice_issue',source_reference:o.reference,quote_total:decimal(price(o.q).total),issued_on:at.slice(0,10),request_id:crypto.randomUUID(),...(o.q.compatible?invoicePayload(o.q):savedQuotePayload(o))})
}
async function updateInvoice(o,q){
 await request('/api.php',{action:'invoice_update',invoice_id:o.original.id,revision:o.original.revision||0,request_id:crypto.randomUUID(),...invoicePayload(q)})
}
async function recordPayment(o,x){
 if(o.nativePaid<o.original.total_cents){
  return request('/planner-state.php',{invoice_id:o.original.id,revision:o.original.revision||0,expected_paid:o.nativePaid,amount:x.amt,when:x.at,reference:x.method,request_id:crypto.randomUUID()})
 }
 if(!o.ordered)throw Error('Check this invoice before recording storage.')
 o.storagePaid=[...(o.storagePaid||[]),x]
 await saveWorkspace('Storage receipt')
}
function trackingLookup(o){
 if(!o?.enabled)return toast('Tracking is available after payment is recorded.')
 const f=document.createElement('form')
 f.method='post';f.action='/tracking';f.target='_blank';f.rel='noopener'
 for(const [name,value] of Object.entries({csrf:token,number:o.number})){
  const el=document.createElement('input');el.type='hidden';el.name=name;el.value=value;f.append(el)
 }
 document.body.append(f);f.submit();f.remove()
}
async function save(msg='Changes saved',go='',operation=null,errorTarget=null){
 if(busy)return
 busy=true
 const before=committed
 app.inert=true
 const shown=sheet.open
 sheet.inert=true
 const indicator=document.createElement('div')
 indicator.className='saveStatus';indicator.textContent='Saving…'
 ;(shown?sheet:document.body).append(indicator)
 let wrote=false
 try{
  if(operation)await operation();else await saveWorkspace(msg)
  wrote=true
  db=await loadAccount()
  committed=copy(db)
  if(sheet.open)sheet.close()
  if(go&&path()!==go)nav(go);else render()
  toast(msg)
 }catch(err){
  db=copy(before)
  if(wrote||/refresh|changed|reload|different version|session expired|fetch|JSON/i.test(err.message)){
   const text=wrote?'Saved. Reload to see the latest records.':'Check the latest records before retrying. '+err.message
   show('Reload workspace',`<div class="pad stack"><p>${e(text)}</p>${btn('reload','Reload','RefreshCw','btn dark')}</div>`)
   ready=false
  }else{
   if(errorTarget){errorTarget.textContent=err.message;errorTarget.hidden=false;errorTarget.scrollIntoView({block:'center'})}
   else if(sheet.open&&$('.error'))fail(err.message)
   else toast(err.message)
   render()
  }
 }finally{indicator.remove();sheet.inert=false;app.inert=!ready;busy=false}
}
let committed
async function start(){
 try{
  db=await loadAccount();committed=copy(db);ready=true;readRoute()
 }catch(err){
  app.innerHTML=`<div class="tracker stack">${brand}<div class="card pad stack"><h2>Unable to load shipping</h2><p>${e(err.message)}</p>${btn('reload','Reload','RefreshCw','btn dark')}<a href="/planner.php?classic=1">Open previous planner</a></div></div>`
 }
}
