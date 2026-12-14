// The item key includes the line occurrence, so two identical descriptions
// can travel in different parcels without sharing a quantity.
const canPack=r=>['paid','ordered','scheduled'].includes(r.stage)
const partial=o=>o.existing&&o.receiving?.dispatch?.pending>0&&o.receiving.dispatch.pending<totalQty(o)
const pendingLines=o=>o.receiving.lines.map(l=>({...l,left:l.qty-(o.receiving.dispatch.sent[l.key]||0)})).filter(l=>l.left>0)
const routeStatus=r=>canPack(r)&&r.ship_on?'Shipping scheduled':db.milestones[r.stage]
const expectedShip=r=>canPack(r)&&r.ship_on?'Expected shipment · '+date(r.ship_on):''
function contentsReview(o){
 const incomplete=o.routes.filter(r=>!canPack(r)&&!r.contents.length)
 if(o.receiving.review||!incomplete.length)return panel('Check depot receipts','<p>Review the invoice quantities and receipts before assigning more items.</p>'+btn('tools:'+o.id+':receiving','Review receipts','Warehouse'))
 return panel('Confirm parcel contents',incomplete.map(r=>{
  const id=o.id+':'+r.id,shipped=eventTime(r.times.shipped)
  const action=shipped?btn('contents:'+id,'Confirm items','PackageCheck','btn yellow'):btn('tools:'+id,'Add shipping date','CalendarDays')
  return `<div class="line wrap"><div class="grow"><b>${e(r.label)}</b><small>${e(routeStatus(r))} · ${dt(eventTime(r.times[r.stage]))}</small>
   <small>${shipped?'Shipped from China · '+dt(shipped):'Add the dispatch date in shipment history first.'}</small></div>${action}</div>`
 }).join('')+'<small>Confirm what was inside each parcel. The remaining items will appear under Not yet shipped.</small>')
}
function dispatchPanel(o){
 const state=o.receiving?.dispatch
 if(!o.existing||!state||!o.receiving.lines.length)return ''
 if(state.pending===null)return contentsReview(o)
 if(!state.pending)return ''
 const open=o.routes.filter(canPack)
 const lines=pendingLines(o).map(l=>{
  const reserved=open.flatMap(r=>r.contents.filter(x=>x.key===l.key).map(x=>r.label+(l.left>1?' ('+x.qty+')':'')+(r.ship_on?' · Expected '+date(r.ship_on):'')))
  const detail=[l.qty>l.received?(l.qty-l.received)+' awaiting receipt':'',l.received>l.qty-l.left?(l.received-l.qty+l.left)+' at depot':'',...reserved].filter(Boolean)
  return `<div class="line"><div class="grow"><b>${l.left} × ${e(l.name)}</b><small>${e(detail.join(' · '))}</small></div></div>`
 }).join('')
 let actions=''
 if(o.confirmed){
  if(o.routes.every(r=>r.stage==='paid'))actions='<small>Record Order placed before shipping.</small>'
  else{
   const free=o.receiving.lines.some(l=>l.qty>l.allocated)
   const target=open.find(r=>!r.contents.length&&!r.ship_on)||open.find(r=>!r.contents.length)
   if(free)actions+=btn('plan:'+o.id+':'+(target?.id||'new'),target?.ship_on?'Edit plan':'Plan shipment','CalendarDays')
   else if(open.length===1)actions+=btn('plan:'+o.id+':'+open[0].id,open[0].ship_on?'Edit plan':'Plan shipment','CalendarDays')
   if(open.length<=1)actions+=btn('milestone:'+o.id+':'+(open[0]?.id||'new')+':shipped','Mark shipped','PackageCheck','btn yellow')
   else actions+=page==='order'?link('go:'+shipmentLink(o),'Manage individual parcels'):'<small>Mark each parcel shipped on its own card below.</small>'
  }
 }
 return panel('Not yet shipped',lines+'<div class="actions sp">'+actions+'</div>',pill(state.pending+' pending','honey'))
}
function parcelItemForm(o,r,history,commit){
 const correct=history&&r.contents.length>0
 const label=r?e(r.label):'New parcel'
 const mode=history?'history':'plan',stage=history?e(routeStatus(r))+' · '+dt(eventTime(r.times[r.stage])):'Not yet shipped'
 const head=`<div class="note mint">${label} · ${inv(o)}<small>${stage}</small></div>`
 const when=history?'<p>Shipped from China · '+dt(eventTime(r.times.shipped))+'</p>':field('Expected shipping date','ship_on',r?.ship_on||'','date')
 const extra=history?`${correct?'<p>Untick any item that was included by mistake. It will return to Not yet shipped. Keep at least one item in the parcel.</p>'+field('Reason for correction','reason'):''}<label class="row"><input type="checkbox" required name="verified" value="yes"><span>I confirm these were the contents of ${label}. The invoice, depot receipts and shipment dates stay unchanged.</span></label>`:'<small>The expected date is visible to the customer. Mark this parcel shipped when it leaves China.</small>'
 let send
 const f=form(correct?'Correct parcel items':history?'Confirm parcel contents':'Plan shipment',head+when+dispatchPicker(o,r,mode)+extra,history?'Confirm items':'Save plan',v=>send({
  action:correct?'correct_contents':history?'confirm_contents':'plan_dispatch',
  ...(history?{verified:v.verified,note:correct?v.reason:'Confirmed the items carried in this previously tracked parcel.'}:{ship_on:v.ship_on})
 }))
 send=wireDispatch(f,o,r,commit,mode)
}
function dispatchPicker(o,r,mode='ship'){
 const history=mode==='history',plan=mode==='plan'
 const state=o.receiving.dispatch
 if(!history&&state.pending===null)return '<div class="note honey">Review the earlier parcel contents and receipts before shipping more items.</div>'
 const lines=history?o.receiving.lines:pendingLines(o)
 const rows=lines.map(l=>{
  const assigned=r?.contents.find(x=>x.key===l.key)?.qty||0
  const available=l.received-l.allocated+assigned,max=plan||history&&r.contents.length?available:l.qty-l.allocated+assigned
  const name=e(l.name)
  if(!max)return '<small>'+name+(plan&&l.qty>l.received?' · Awaiting depot receipt':' · Assigned to another parcel')+'</small>'
  const checked=assigned||!history&&lines.length===1
  return `<div class="pickLine" data-key="${l.key}" data-available="${available}">
   <div class="row"><label class="row grow"><input type="checkbox" ${checked?'checked':''}><span class="grow">${name}<small>${available} of ${max} ready at depot</small></span></label>
   <input type="number" aria-label="Quantity for ${name}" value="${assigned||max}" inputmode="numeric" min="1" max="${max}" step="1" required ${max===1?'hidden':''}></div>
   <label hidden><span></span><input type="date" required></label>
  </div>`
 }).join('')
 return `<div class="dispatchPicker">
  <div class="between wrap"><h3>${history?'Items in this parcel':plan?'Items to ship':'Items shipped from China'}</h3><button type="button" class="link" data-select-all>Select all</button></div>
  <small>${history?'Tick only the items that travelled in this parcel. Leave the rest unticked.':plan?'Select items already at the depot. If you are waiting for them to arrive, you can save a date first.':'Tick only what left in this parcel. Unticked items stay pending.'}</small>
  ${rows}<div class="note mint" aria-live="polite"></div>
 </div>`
}
function wireDispatch(f,o,r,commit,mode='ship'){
 const history=mode==='history',plan=mode==='plan'
 const picker=f.querySelector('.dispatchPicker')
 const rows=picker?[...picker.querySelectorAll('.pickLine')]:[]
 const boxes=rows.map(el=>el.querySelector('[type=checkbox]'))
 const all=picker?.querySelector('[data-select-all]')
 const summary=document.createElement('small')
 summary.className='grow'
 f.querySelector('.bar button[type=submit]').before(summary)
 function refresh(){
  if(mode==='ship'){
   const stage=f.elements.stage.value,shipping=stage==='shipped'
   f.querySelector('#planned').hidden=stage!=='scheduled'
   f.elements.ship_on.required=stage==='scheduled'
   f.elements.ship_on.disabled=stage!=='scheduled'
   const group=f.querySelector('#dispatch')
   group.hidden=group.disabled=!shipping
   summary.hidden=!shipping||!picker
   if(summary.hidden)return
  }
  let sent=0
  rows.forEach((el,k)=>{
   const qty=el.querySelector('[type=number]'),day=el.querySelector('[type=date]')
   qty.disabled=!boxes[k].checked
   const n=qty.disabled?0:Number(qty.value),missing=n-Number(el.dataset.available)
   day.parentNode.hidden=day.disabled=missing<=0
   day.parentNode.firstElementChild.textContent='Received at China depot · '+missing+(missing===1?' unit':' units')
   day.max=history?r.times.shipped[0]:plan?stamp().slice(0,10):f.elements.at.value.slice(0,10)||stamp().slice(0,10)
   sent+=n
  })
  const left=o.receiving.dispatch.pending-sent
  summary.textContent=sent+' selected'+(history||plan?'':' · '+Math.max(0,left)+' pending')
  picker.querySelector('[aria-live]').textContent=history?sent+' selected for '+r.label:plan?sent+' planned · No items marked shipped':left<0?'Check the quantities above.':sent+' shipping now · '+left+' not yet shipped'
  all.textContent=boxes.every(x=>x.checked)?'Clear selection':'Select all'
  all.hidden=!boxes.length
 }
 if(all)all.onclick=()=>{const check=!boxes.every(x=>x.checked);boxes.forEach(x=>x.checked=check);refresh()}
 f.addEventListener('input',refresh)
 if(mode==='ship')f.elements.stage.onchange=refresh
 refresh()
 return input=>{
  const data={...input,revision:o.receiving.dispatch.revision,parcel_id:r?.id||'new'}
  if(!boxes.some(x=>x.checked)&&(!plan||r?.contents.length||o.receivedCount===totalQty(o)))return fail('Select the items in this parcel.')
  rows.forEach((el,k)=>{
   if(!boxes[k].checked)return
   const day=el.querySelector('[type=date]'),key=el.dataset.key
   data['allocation['+key+']']=el.querySelector('[type=number]').value
   if(!day.disabled)data['receipt['+key+']']=day.value
  })
  commit(data)
 }
}
