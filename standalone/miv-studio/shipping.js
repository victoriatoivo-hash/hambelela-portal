// Read both parcel systems by invoice ID. A missing receipt never implies a physical location.
const zones={waiting:'Awaiting confirmation',china:'China',transit:'In transit',sa:'South Africa',na:'Namibia',done:'Completed'}
const shipmentLink=o=>'shipment/'+o.original.id
const contact=o=>(o.original&&db.contacts[o.original.id])||{
 name:doc(o).name||o.savedOrder?.customer_name||'',phone:billingPhone(o),
 address:o.savedOrder?.source.deliveryAddress||o.savedOrder?.source.address||o.raw?.deliveryAddress||o.raw?.address||''
}
const collectionFor=p=>(p.dates?p:batch(p.batch))?.saCollection
const eventTime=([day,time]=[])=>day?day+(time?'T'+time:''):''
const legacyStage=r=>Object.keys(db.milestones).indexOf(r.stage)
const saStops=['warehouse_sa','still_warehouse_sa','awaiting_collection_sa']
const pickupInput=value=>field('Estimated collection in South Africa','pickup_eta',value||'','datetime-local')+'<small>Customers see this estimate until collection is recorded. Use South Africa time (UTC+2).</small>'
const pickupText=eta=>eta?'<small>Estimated collection · '+dt(eta)+' CAT</small>':''
const pickupCard=(eta,action)=>eta?`<div class="note honey between wrap"><div><b>Estimated collection · South Africa</b><small>${dt(eta)} CAT</small></div>${btn(action,'Edit estimate','CalendarClock','link')}</div>`:''
function removeUpdate(o,r,s,commit){
 const target=r.stage===s?Object.keys(db.milestones).filter(k=>k!==s&&r.times[k]).pop()||'paid':r.stage
 const stage=e(db.milestones[s])
 form('Remove shipment update',`<div class="note orange">${e(r.label)} · ${inv(o)}<h3>${stage}</h3><small>${dt(eventTime(r.times[s]))}</small></div>
 <p>${target===r.stage?'Current status stays':'Status will return to'} <b>${e(db.milestones[target])}</b>.</p>
 <small>This removes the update from customer tracking. The original entry and reason stay in the private history. Products, receipts and other parcels are kept.</small>
 ${field('Reason for removing this update','reason','','text','required maxlength="300"')}
 <label class="row"><input type="checkbox" name="verified" value="yes" required>Remove this update from the timeline</label>`,'Remove update',v=>commit({action:'retract_stage',parcel_id:r.id,version:r.version,milestone_key:s,target,...v}))
}
function removeButton(key,label){
 return btn(key,'','Trash2','removeUpdate','aria-label="Remove update · '+e(label)+'" title="Remove update"')
}
function parcelLocations(o){
 if(!o.invoice)return []
 if(o.existing&&o.routes.length)return o.routes.map(r=>{
  const s=r.stage
  const zone=s==='completed'?'done':['arrived_sa',...saStops,'collected_sa'].includes(s)?'sa':['shipped','transit_sa','transit_na'].includes(s)?'transit':legacyStage(r)>=Object.keys(db.milestones).indexOf('border')?'na':r.contents.length||s==='scheduled'&&o.receivedCount||o.receivedCount&&s==='ordered'?'china':'waiting'
  return {zone,o,r,estimate:r.pickupEta,label:r.label,at:eventTime(r.times[s]),status:routeStatus(r),ready:s==='ready'}
 })
 const rows=o.parcels.map(p=>{
  const s=stage(p),zone=s===7?'done':s>=4?'na':s===2?'sa':s>=1?'transit':'china'
  const sa=s===2&&batchSaStatus(saFor(p))
  return {o,p,zone,label:p.tracking||p.id,estimate:sa?.estimate,at:p.handover?.at||sa?.at||dates(p)[s]||p.at,status:p.handover?.type||sa?.status||(s===2?'Arrived in South Africa':s>=0?states[s]:'Received in China'),ready:s===6}
 })
 if(!rows.length||remaining(o)>0)rows.push({o,zone:'waiting',label:'Order',status:!funded(o)?'Awaiting payment':!o.confirmed?'Confirm payment':!o.ordered?'Awaiting purchase':'Awaiting arrival in China'})
 return rows
}
const shipmentRows=()=>db.orders.flatMap(parcelLocations)
const customerSearch=o=>match(o)||[contact(o).name,contact(o).phone,contact(o).address,...o.routes.map(r=>r.label),...o.parcels.map(p=>p.batch)].join(' ').toLowerCase().includes(term.toLowerCase())
const shipmentViews=[['all','All shipments'],['tracked','Tracked'],['active','Open orders'],['pending','Not yet shipped'],['batches','Shipment batches'],['waiting','Awaiting confirmation'],['china','China'],['transit','In transit'],['sa','South Africa'],['pickup','Awaiting SA collection'],['na','Namibia'],['ready','Ready for collection'],['done','Completed']]
const trackedRow=x=>!!(x.r||x.p||x.o.ordered)
const orderCount=rows=>new Set(rows.map(x=>x.o.original.id)).size
function shipmentList(){
 const group=key||'all',query=term.trim().toLowerCase()
 const batches=db.batches.filter(b=>!query||b.id.toLowerCase().includes(query)||members(b).some(({o})=>customerSearch(o)))
 if(group==='batches')return batchCards(batches)||noShipmentResults(group)
 const rows=shipmentRows().filter(x=>{
  if(query&&!customerSearch(x.o)&&!x.status.toLowerCase().includes(query))return false
  if(group==='all')return true
  if(group==='pickup')return !!x.estimate
  if(group==='tracked')return trackedRow(x)
  if(group==='pending'){
   if(x.r)return canPack(x.r)||partial(x.o)&&x.r===x.o.routes[0]&&!x.o.routes.some(canPack)
   return x.p?stage(x.p)<1:!!x.o.ordered
  }
  if(group==='active')return x.zone!=='done'||partial(x.o)&&x.o.routes.every(r=>r.stage==='completed')&&x.r===x.o.routes[0]
  return group==='ready'?x.ready:x.zone===group
 })
 // Keep each parcel visible, but count an invoice with multiple parcels only once.
 const rank=x=>!trackedRow(x)?2:x.zone==='done'?1:0
 rows.sort((a,b)=>rank(a)-rank(b)||(b.at||'').localeCompare(a.at||''))
 const cards=rows.map(x=>{
  const {o,p,r,zone}=x,c=contact(o),n=zone==='china'?0:zone==='sa'?1:zone==='na'||zone==='done'?3:2
  const preview=r?.contents.length?'<small>'+r.contents.map(x=>x.qty+' × '+e(x.name)).join(', ')+'</small>':orderPreview(o)
  return `<section class="card pad shipCard">
  <div class="between wrap"><span class="eyebrow">${I('MapPin')} ${zones[zone]}</span>${pill(r?.delay?'Delayed':x.status,r?.delay?'rose':['na','done'].includes(zone)?'mint':zone==='waiting'?'soft':'honey')}</div>
  ${btn('go:'+shipmentLink(o),avatar(c.name,o.id)+'<div class="grow"><h2>'+e(c.name)+'</h2><small>'+inv(o)+' · '+ref(o)+'</small>'+preview+'</div>'+I('ChevronRight'),'','row block rowBtn')}
  ${partial(o)?'<small>'+o.receiving.dispatch.pending+' not yet shipped · '+pendingLines(o).map(l=>e(l.name)).join(', ')+'</small>':''}
  <div class="shipBand tile${n}">${wave}${ico(p?.batch?'Plane':'Package')}<div class="grow"><b>${e(x.label)}${p?.batch?' · '+e(p.batch):''}</b><small>${r&&expectedShip(r)?expectedShip(r):x.at?dt(x.at):e(x.status)}</small>${pickupText(x.estimate)}</div></div>
  <div class="between wrap">${link('go:order/'+o.id,'Open order')}${btn('go:'+shipmentLink(o),zone==='done'?'View history':'Manage shipment','','btn dark')}</div></section>`
 }).join('')
 // A batch without assigned parcels has no customer card yet.
 const unassigned=group==='all'?batchCards(batches.filter(b=>!members(b).length)):''
 return (cards+unassigned)||noShipmentResults(group)
}
function noShipmentResults(group){
 const message=term.trim()?'No matches for this search':group==='batches'?'No shipment batches yet. Individual shipments are listed under All shipments.':group==='all'?'No shipment records found for this account.':'No shipments match this filter.'
 const action=group==='all'&&!term?btn('reload','Refresh shipments','RefreshCw'):btn('go:shipments/all','Show all shipments','Plane','btn yellow')
 return '<section class="card pad stack shipmentEmpty">'+empty(message,'Package')+action+'</section>'
}
function shipments(){
 const tracked=orderCount(shipmentRows().filter(trackedRow))
 const views=shipmentViews.map(([id,label])=>[id,id==='tracked'?label+' · '+tracked:label])
 return `<div class="between wrap">${tab(views,key,'shipments/')}${search('Customer, invoice or parcel')}</div>
 <div class="between wrap">
 ${link('go:shipments/tracked',tracked+(tracked===1?' tracked order':' tracked orders'))}
 ${key==='batches'?link('go:shipments/all','All shipments'):link('go:shipments/batches','Batches · '+db.batches.length)}
 ${btn('reload','Refresh','RefreshCw','link')}</div><div id="results" class="grid">${shipmentList()}</div>`
}
function shipmentSummary(o){
 const list=parcelLocations(o)
 return dispatchPanel(o)+`<div class="stack tight">${list.map(x=>`<div class="line">${ico('MapPin',x.zone==='na'?'mint':'honey')}<div class="grow"><b>${e(x.label)} · ${zones[x.zone]}</b><small>${e(x.status)} ${dt(x.at)}</small>${pickupText(x.estimate)}${x.r?parcelDetails(o,x.r):''}</div></div>`).join('')}
 ${btn('go:'+shipmentLink(o),'Manage shipment','Plane','btn yellow')}</div>`
}
function editContact(o){
 const c=contact(o)
 form('Edit delivery details',`<div class="note mint">${inv(o)} · These details apply to every parcel on this order. The issued invoice stays unchanged.</div>
 ${field('Customer name','name',c.name,'text','required maxlength="120"')}${field('Phone','phone',c.phone,'tel','maxlength="40"')}
 <label>Delivery address or collection instructions<textarea name="address" maxlength="300" rows="3">${e(c.address)}</textarea></label>`,'Save details',v=>{
  if(!v.name.trim())return fail('Enter a name.')
  db.contacts[o.original.id]={name:v.name.trim(),phone:v.phone.trim(),address:v.address.trim()}
  save('Delivery details saved')
 })
}
function shipmentDetail(){
 const o=db.orders.find(x=>x.original?.id===Number(key))
 if(!o)return back('shipments','Shipments')+empty('Shipment unavailable')
 const c=contact(o),id=o.id
 const actions=btn('go:order/'+id,'Open order','ClipboardList')+(o.enabled?btn('track:'+id,'Customer tracking','Eye')+btn('copyTrack:'+id,'Copy tracking details'):'')
 const info=`<div class="card pad shipCard"><div class="between wrap"><div class="row">${avatar(c.name,id)}<div class="grow"><h2>${e(c.name)}</h2><small>${e(c.phone||'No phone number')}</small></div></div>${btn('contact:'+id,'Edit details','Pencil','link')}</div>
 ${c.address?'<p class="small">'+e(c.address)+'</p>':''}
 <div class="shipBand tile3">${wave}<div><b>${inv(o)}</b><small>${ref(o)} · ${service(o.invoice)} · ${kg(price(o.invoice).weight)}</small></div></div>
 <div class="actions">${actions}</div></div>`
 const documents=panel('Documents',documentRows(o))
 let body=''
 if(!funded(o))body=panel('Payment required',`<p>Invoice balance · ${money(balance(o))}</p>${btn('pay:'+id,'Record payment','Wallet','btn yellow sp')}`)
 else if(!o.confirmed)body=panel('Confirm payment',`<p>Verify the payment to start shipment updates.</p>${btn('verify:'+id,'Review payment','Wallet','btn yellow sp')}`)
 else if(o.existing){
  body=`<div class="card pad stack"><div class="between wrap"><h2>China warehouse</h2>${btn('tools:'+id+':receiving','Receipts & photos','Warehouse','link')}</div><small>${o.receivedCount} of ${totalQty(o)} items received</small><div class="track"><div style="width:${Math.min(100,o.receivedCount/totalQty(o)*100)}%"></div></div></div>
  ${dispatchPanel(o)}${o.routes.map(r=>trackedParcel(o,r)).join('')}${btn('addParcel:'+id,'Add another parcel','Plus')}`
 }else{
  body=`<div class="card pad stack"><div class="between wrap"><h2>China warehouse</h2>${o.ordered?btn('buy:'+id,'Edit order time','Pencil','link'):''}</div>
  <small>${received(o)} of ${totalQty(o)} items received${o.ordered?' · Ordered '+dt(o.ordered):''}</small>
  ${!o.ordered?nextBtn(o):remaining(o)?btn('receive:'+id,'Receive items','Plus','btn yellow'):''}</div>`
  for(const p of o.parcels){
   const b=batch(p.batch),d=dates(p),s=stage(p)
   body+=`<section class="card pad stack"><div class="between wrap"><h2>${e(p.tracking||p.id)}</h2>${pill(parcelLocations(o).find(x=>x.p===p).status,'mint')}</div>
   ${b?`<div class="airstrip tile2">${wave}${stageRoute(s)}</div><div class="between wrap">${link('go:batch/'+b.id,b.id)}${btn('exception:'+id+':'+p.id,'Separate updates','Route','link')}</div>
   <small>${p.dates?'Only this parcel updates.':'Updates apply to the linked batch. Choose separate updates to change just this parcel.'}</small>
   ${shipmentTimeline(p.dates?p:b,p.dates?'parcelEvent:'+p.id:'event:'+b.id)}`:''}
   ${parcelBlock(o,p)}</section>`
  }
 }
 return `${back('shipments','Shipments')}<div class="split shipmentDetail"><div class="stack">${info}${panel(counts('Products',totalQty(o)),orderProducts(o))}${documents}</div><div class="stack">${body}</div></div>`
}
function trackedParcel(o,r){
 const id=o.id+':'+r.id,seq=Object.keys(db.milestones),pos=legacyStage(r)
 const planned=canPack(r)&&r.ship_on&&o.routes.some(x=>x.stage!=='paid')
 const rows=seq.slice(2).filter((s,k)=>r.times[s]||!planned&&k+2===pos+1)
 return `<section class="card pad stack"><div class="between wrap"><h2>${e(r.label)}</h2>${pill(routeStatus(r),canPack(r)?'honey':'mint')}</div>
 <div class="airstrip tile2">${wave}${stageRoute(pos>=seq.indexOf('border')?4:pos>=seq.indexOf('transit_na')?3:pos>=seq.indexOf('arrived_sa')?2:pos>=4?1:0)}</div>
 ${parcelDetails(o,r)}
 ${r.contents.length&&r.times.shipped&&!o.receiving?.review?btn('contents:'+id,'Correct items','Pencil','link'):''}
 ${pickupCard(r.pickupEta,'pickupEta:'+id)}
 ${canPack(r)&&o.receiving?.dispatch?.pending&&o.routes.some(x=>x.stage!=='paid')?`<div class="note honey between wrap"><b>${expectedShip(r)||'No expected shipping date'}</b>${btn('plan:'+id,r.ship_on?'Edit plan':'Plan shipment','CalendarDays','link')}</div>`:''}
 ${r.delay?'<div class="note orange">'+e(r.delay)+'</div>':''}
 <div class="between wrap"><div><small>South Africa ETA</small>${date(r.eta_sa)}</div><div><small>Namibia ETA</small>${date(r.eta_na)}</div>${btn('eta:'+id,'Edit dates','Pencil','link')}</div>
 <div class="actions">${planned?btn('milestone:'+id+':shipped','Mark shipped','PackageCheck','btn yellow'):pos<seq.length-1?btn('milestone:'+id,'Update shipment','Plus','btn yellow'):''}
 ${!planned&&canPack(r)&&o.routes.filter(canPack).length>1&&o.receiving?.dispatch?.pending&&o.routes.some(x=>x.stage!=='paid')?btn('milestone:'+id+':shipped','Mark shipped','PackageCheck'):''}
 ${['arrived_sa','warehouse_sa','still_warehouse_sa'].includes(r.stage)?btn('milestone:'+id+':collected_sa','Collected in South Africa','PackageCheck'):''}
 ${['shipped','transit_sa'].includes(r.stage)?btn('milestone:'+id+':arrived_sa','Arrived in South Africa','MapPin'):''}</div>
 <div class="timeline" ${rows.length?'':'hidden'}>${rows.map(s=>{
  const at=eventTime(r.times[s])
  return `<div class="event ${at?'done':'now'}"><span class="pin">${I(at?'Check':'Clock')}</span><div class="between"><div class="grow"><b>${e(db.milestones[s])}</b><small>${at?dt(at):'Next step'}</small></div><div class="updateActions">${btn((at?'correct:':'milestone:')+id+':'+s,at?'Edit':'Record',at?'Pencil':'Plus','link')}${at&&(r.stage===s||!['ordered','shipped'].includes(s))?removeButton('retract:'+id+':'+s,db.milestones[s]):''}</div></div></div>`
 }).join('')}</div>
 <div class="actions">${btn('tools:'+id,'Contents & history','Package')}${pos<seq.length-1?btn('delay:'+id,r.delay?'Resume':'Report delay'):''}${btn('photos:'+id,'Add photos')}</div></section>`
}
function batchSaStatus(x){
 if(!x||!x.dates?.[2]||x.dates[3])return null
 if(x.saCollection)return {status:'Collected in South Africa',at:x.saCollection}
 const key=saStops.filter(s=>x.saEvents?.[s]).pop()
 if(!key)return null
 const event=x.saEvents[key]
 return {status:db.milestones[key],at:event.at,estimate:event.estimate}
}
const saFor=p=>p.dates?p:batch(p.batch)
function separateParcel(p){
 if(p.dates)return
 const shared=saFor(p)
 if(shared?.saCollection)p.saCollection=shared.saCollection
 if(shared?.saEvents)p.saEvents=copy(shared.saEvents)
 p.dates=[...dates(p)]
}
function clearSeparateDates(p){
 delete p.dates;delete p.saCollection;delete p.saEvents
}
function shipmentTimeline(x,edit){
 const d=x.dates,rows=stages.map((t,i)=>[t,d[i],i===1?dt(x.departure):i===2?dt(x.sa):i===4?dt(x.na):'',i])
 const last=d.findLastIndex(Boolean)
 if(!d[2])return timeline(rows,edit)
 const collected=x.saCollection,open=!collected&&!d[3]
 const current=batchSaStatus(x),id=edit.split(':')[1],kind=edit.startsWith('event:')?'batch':'parcel'
 const history=saStops.filter(key=>x.saEvents?.[key]).map(key=>[db.milestones[key],x.saEvents[key].at,'',key])
 rows.splice(3,0,...history,['Collected in South Africa',collected,'Record actual collection','sa'])
 const extras=open?saStops.slice(history.length?saStops.indexOf(history.at(-1)[3])+1:0):[]
 const plan=extras.length?'<div class="actions">'+extras.map(key=>btn(edit+':'+key,e(db.milestones[key].split(' · ')[0]),'Plus')).join('')+'</div>':''
 return (current?.estimate?pickupCard(current.estimate,edit+':awaiting_collection_sa'):'')+plan+timeline(rows,edit,3+history.length,kind+':'+id,last)
}
function batchSaEvent(x,individual,key,remove=false){
 const current=individual?saFor(x):x,d=current.dates,scope=individual?'Only this parcel will change.':x.id+' · All parcels following this batch will update.'
 const list=individual?[{p:x,o:orderFor(x)}]:members(x).filter(a=>!a.p.dates)
 const item=current.saEvents?.[key],index=saStops.indexOf(key)
 const title=key==='sa'?'Collected in South Africa':index>=0?db.milestones[key]:stages[Number(key)]
 const at=item?.at||(key==='sa'?current.saCollection:d[Number(key)])
 if(remove){
  form('Remove shipment update',`<div class="note orange">${e(scope)}<h3>${e(title)}</h3><small>${dt(at)}</small></div>
  ${field('Reason for removing this update','reason','','text','required maxlength="300"')}
  <label class="row"><input type="checkbox" required>Remove this update from customer tracking</label>`,'Remove update',v=>{
   if(!at||!v.reason.trim())return fail('Enter a reason for this correction.')
   if(individual)separateParcel(x)
   if(index>=0)delete x.saEvents[key]
   else if(key==='sa')delete x.saCollection
   else x.dates[Number(key)]=''
   for(const {o,p} of list)log(o,p.id+' · Removed '+title+' · '+at+' · '+v.reason.trim())
   save('Update removed')
  })
  return
 }
 const prev=saStops.slice(0,index).map(k=>current.saEvents?.[k]?.at).filter(Boolean).pop()||d[2]
 const next=saStops.slice(index+1).map(k=>current.saEvents?.[k]?.at).find(Boolean)||current.saCollection||d[3]||stamp()
 const estimate=key==='awaiting_collection_sa'
 form(title,`<p>${e(scope)}</p>${actualField(at,prev,next)}${estimate?pickupInput(item?.estimate):''}`,'Save update',v=>{
  if(estimate&&v.pickup_eta<v.at)return fail('Estimated collection cannot precede the warehouse update.')
  if(individual)separateParcel(x)
  x.saEvents??={}
  x.saEvents[key]={at:v.at,...(estimate?{estimate:v.pickup_eta}:{})}
  if(at)for(const {o,p} of list)log(o,p.id+' · '+title+' corrected from '+at)
  save('Warehouse update saved')
 })
}
function collectionEvent(x,individual){
 const d=individual?dates(x):x.dates
 const previous=individual?collectionFor(x):x.saCollection
 form('Collected in South Africa',`<p>${individual?'Only this parcel will change.':e(x.id)+' · All parcels following this batch will update.'}</p>${actualField(previous,d[2],d[3]||stamp())}`,'Save collection',v=>{
  if(previous)for(const {o,p} of individual?[{o:orderFor(x),p:x}]:members(x).filter(a=>!a.p.dates))log(o,p.id+' · South Africa collection corrected from '+dt(previous))
  if(individual)separateParcel(x)
  x.saCollection=v.at;save('South Africa collection saved')
 })
}
function actualField(value='',min='',max=stamp()){
 return dateField('Actual date and time','at',value||'',min,max)+
 '<div class="actions">'+btn('when:today','Today')+btn('when:yesterday','Yesterday')+btn('when:now','Now')+'</div><small>Enter when this happened, in Windhoek or South Africa time.</small>'
}
async function postShipment(o,input){
 const body=input instanceof FormData?input:new FormData()
 if(input!==body)for(const [k,v] of Object.entries(input))body.set(k,v)
 body.set('invoice_id',o.original.id);body.set('csrf',token);body.set('studio',owner)
 const res=await fetch('/shipments.php',{method:'POST',body})
 if(res.redirected)throw Error('Session expired. Reload to sign in.')
 const data=await res.json()
 if(!data.ok)throw Error(data.message||'Unable to save this shipment.')
}
async function receivingTools(o,part){
 const title=part==='receiving'?'Receipts & photos':'Contents & history'
 show(title,'<div class="pad">Loading…</div>',true)
 const el=sheet.lastElementChild
 try{
  const res=await fetch('/shipments.php?id='+o.original.id+'&tools='+encodeURIComponent(part),{cache:'no-store'})
  if(!res.ok||res.redirected)throw Error('Reload to view these records.')
  const html=await res.text()
  if(!el.isConnected)return
  el.classList.add('receivingTools')
  el.innerHTML=html
  el.querySelectorAll('form').forEach(f=>{
   const error=document.createElement('p');error.hidden=true;error.className='error';error.role='alert';f.append(error)
   f.onsubmit=ev=>{
    ev.preventDefault()
    const data=new FormData(f,ev.submitter)
    el.querySelectorAll('.error').forEach(x=>x.hidden=true)
    save('Shipment saved','',()=>postShipment(o,data),error)
   }
  })
 }catch(err){el.textContent=err.message}
}
function shippingAction(op,o,k,s){
 const r=o?.routes?.find(x=>x.id===Number(k))
 const commit=data=>save('Shipment saved','',()=>postShipment(o,data))
 const update=data=>commit({action:'update',parcel_id:r.id,version:r.version,...data})
 const note=field('Update note','note','','text','maxlength="300"')
 const expected=()=>(canPack(r)?field('Expected shipping date','ship_on',r.ship_on,'date',''):'')+field('South Africa ETA','eta_sa',r.eta_sa,'date','')+field('Namibia ETA','eta_na',r.eta_na,'date','')
 switch(op){
 case 'when':{
  const el=$('#entry [name=at]'),t=stamp(k==='yesterday'?-1:0)
  el.value=k==='now'?t:t.slice(0,11)+(el.value.slice(11)||t.slice(11))
  el.dispatchEvent(new Event('input',{bubbles:true}));el.focus();break
 }
 case 'copyTrack':show('Customer tracking',`<div class="pad stack"><textarea rows="4" readonly>Track your parcel at ${location.origin}/tracking with invoice number ${inv(o)}.</textarea>${btn('copy','Copy tracking details','Copy','btn yellow')}</div>`);break
 case 'contents':case 'plan':parcelItemForm(o,r,op==='contents',commit);break
 case 'retract':removeUpdate(o,r,s,commit);break
 case 'pickupEta':form('Edit estimated collection',pickupInput(r.pickupEta),'Save estimate',v=>commit({action:'pickup_eta',parcel_id:r.id,version:r.version,...v}));break
 case 'contact':editContact(o);break
 case 'tools':receivingTools(o,k);break
 case 'verify':{
  const linked=o.enabled
  if(!linked)form('Enable tracking','<p>Connect this invoice to its customer tracking page.</p>','Enable tracking',()=>commit({action:'enable'}))
  else form('Verify full payment','<p>Match the full payment recorded against '+inv(o)+'. This does not add a payment.</p>','Confirm recorded payment',()=>commit({action:'pay',basis:'linked',total:o.original.total_cents,version:o.trackerVersion}))
  break
 }
 case 'addParcel':form('New parcel',field('Parcel name','label'),'Add parcel',v=>commit({action:'parcel',...v}));break
 case 'eta':form('Expected dates',expected()+note+'<small>Include a reason when revising dates.</small>','Save dates',v=>update({kind:'eta',day:stamp().slice(0,10),...v}));break
 case 'photos':form('Private shipment photos','<label>Choose up to four photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple name="photos[]" required></label>'+actualField(),'Save photos',(v,f)=>{
  const data=new FormData(f)
  for(const [key,value] of Object.entries({action:'update',kind:'photo',parcel_id:r.id,version:r.version,day:v.at.slice(0,10)}))data.set(key,value)
  commit(data)
 });break
 case 'delay':form(r.delay?'Resume shipment':'Report delay',actualField()+field('Reason','note'),'Save update',v=>update({kind:r.delay?'resume':'delay',day:v.at.slice(0,10),note:v.note}));break
 case 'milestone':case 'correct':{
  const edit=op==='correct',later=k==='new',picker=!!o.receiving?.lines.length&&!edit&&(later||canPack(r))
  let steps=later?[['shipped',db.milestones.shipped]]:Object.entries(db.milestones).slice(legacyStage(r)+1)
  if(picker&&!later){
   const end=o.routes.every(x=>x.stage==='paid')?'ordered':'shipped'
   steps=steps.slice(0,steps.findIndex(([stage])=>stage===end)+1)
  }
  let sendItems
  const at=edit?eventTime(r.times[s]):''
  const old=at.length===16?at:''
  const f=form(edit?'Correct shipment time':'Update shipment',`
  <div class="note mint">${e(contact(o).name)} · ${later?'New parcel':e(r.label)}<small>${inv(o)}</small></div>
  ${edit?'<h3>'+e(db.milestones[s])+'</h3><small>Previously recorded · '+dt(at)+'</small>':sel('Shipment stage','stage',s||steps[0][0],steps)}
  ${actualField(old,o.paidOn?o.paidOn.slice(0,10)+'T00:00':'')}
  ${edit?field('Reason for correction','reason'):'<div id="planned">'+field('Expected shipping date','ship_on',r?.ship_on,'date','')+'</div>'+
   (!picker?'<fieldset id="collectionEstimate" hidden disabled>'+pickupInput()+'</fieldset>':'')+
   (picker?'<fieldset id="dispatch">'+dispatchPicker(o,r)+'</fieldset>':'')+note+'<small>Add a note if you skipped a step or want to explain a delay.</small>'}`,'Save update',v=>{
    const day=v.at.slice(0,10),clock=v.at.slice(11)
    if(edit)commit({action:'correct_time',parcel_id:r.id,version:r.version,milestone_key:s,day,clock,reason:v.reason})
    else if(picker&&v.stage==='shipped')sendItems({action:'dispatch',day,clock,note:v.note})
    else update({stage:v.stage,day,clock,note:v.note||((v.stage==='arrived_sa'&&r.stage==='shipped')?'Arrival confirmed without a separate transit update.':''),...(v.stage==='scheduled'?{ship_on:v.ship_on}:v.stage==='awaiting_collection_sa'?{pickup_eta:v.pickup_eta}:{})})
  })
  if(picker)sendItems=wireDispatch(f,o,r,commit)
  else if(!edit){
   const toggle=()=>{
    const stage=f.elements.stage.value,eta=f.querySelector('#collectionEstimate')
    $('#planned').hidden=stage!=='scheduled'
    f.elements.ship_on.required=stage==='scheduled'
    f.elements.ship_on.disabled=stage!=='scheduled'
    eta.hidden=eta.disabled=stage!=='awaiting_collection_sa'
   }
   f.elements.stage.onchange=toggle;toggle()
  }
  break
 }
 }
}
function documentRows(o){
 return [...(o.raw?[['Quote',ref(o),o.created]]:[]),...(o.invoice?[['Invoice',inv(o),o.issued]]:[])].map(([name,id,at])=>
 '<div class="line documentRow">'+btn('doc:'+o.id+':'+name,ico('FileText',name==='Quote'?'honey':'mint')+'<div class="grow"><b>'+name+' · '+id+'</b><small>'+date(at)+'</small></div>','','row grow')+
 btn('download:'+o.id+':'+name,'Download PDF','','btn','aria-label="Download '+name.toLowerCase()+' PDF"')+'</div>').join('')
}
