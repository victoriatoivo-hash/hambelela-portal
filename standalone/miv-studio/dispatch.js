// The item key includes the line occurrence, so two identical descriptions
// can travel in different parcels without sharing a quantity.
const canPack=r=>['paid','ordered','scheduled'].includes(r.stage)
const partial=o=>o.existing&&o.receiving?.dispatch?.pending>0&&o.receiving.dispatch.pending<totalQty(o)
const pendingLines=o=>o.receiving.lines.map(l=>({...l,left:l.qty-(o.receiving.dispatch.sent[l.key]||0)})).filter(l=>l.left>0)
function dispatchPanel(o){
 const state=o.receiving?.dispatch
 if(!o.existing||!state||!o.receiving.lines.length)return ''
 if(state.pending===null)return '<div class="note honey">Check earlier parcels under Contents &amp; history and review depot receipts before sending more items.</div>'
 if(!state.pending)return ''
 const open=o.routes.filter(canPack)
 const lines=pendingLines(o).map(l=>{
  const reserved=open.filter(r=>r.contents.some(x=>x.key===l.key)).map(r=>r.label)
  const detail=[l.qty>l.received?(l.qty-l.received)+' awaiting receipt':'',l.received>l.qty-l.left?(l.received-l.qty+l.left)+' at depot':'',...reserved].filter(Boolean)
  return `<div class="line"><div class="grow"><b>${l.left} × ${e(l.name)}</b><small>${e(detail.join(' · '))}</small></div></div>`
 }).join('')
 const action=!o.confirmed?'':open.length>1?'<small>Use Update shipment on the parcel that left China.</small>':
  open.length&&!o.routes.some(r=>r.stage!=='paid')?'<small>Record Order placed before shipping.</small>':
  btn('milestone:'+o.id+':'+(open[0]?.id||'new')+':shipped','Mark shipped','PackageCheck','btn yellow')
 return panel('Not yet shipped',lines+action,pill(state.pending+' pending','honey'))
}
function dispatchPicker(o,r){
 const state=o.receiving.dispatch
 if(state.pending===null)return '<div class="note honey">Review the earlier parcel contents and receipts before shipping more items.</div>'
 const lines=pendingLines(o)
 const rows=lines.map(l=>{
  const assigned=r?.contents.find(x=>x.key===l.key)?.qty||0
  const max=l.qty-l.allocated+assigned,available=l.received-l.allocated+assigned
  const name=e(l.name)
  if(!max)return '<small>'+name+' · Assigned to another parcel</small>'
  const checked=assigned||lines.length===1
  return `<div class="pickLine" data-key="${l.key}" data-available="${available}">
   <div class="row"><label class="row grow"><input type="checkbox" ${checked?'checked':''}><span class="grow">${name}<small>${available} of ${max} ready at depot</small></span></label>
   <input type="number" aria-label="Quantity shipped for ${name}" value="${assigned||max}" inputmode="numeric" min="1" max="${max}" step="1" required ${max===1?'hidden':''}></div>
   <label hidden><span></span><input type="date" required></label>
  </div>`
 }).join('')
 return `<div class="dispatchPicker">
  <div class="between wrap"><h3>Items shipped from China</h3><button type="button" class="link" data-select-all>Select all</button></div>
  <small>Tick only what left in this parcel. Unticked items stay pending.</small>
  ${rows}<div class="note mint" aria-live="polite"></div>
 </div>`
}
function wireDispatch(f,o,r,commit){
 const picker=f.querySelector('.dispatchPicker')
 const rows=picker?[...picker.querySelectorAll('.pickLine')]:[]
 const boxes=rows.map(el=>el.querySelector('[type=checkbox]'))
 const all=picker?.querySelector('[data-select-all]')
 const summary=document.createElement('small')
 summary.className='grow'
 f.querySelector('.bar button[type=submit]').before(summary)
 function refresh(){
  const stage=f.elements.stage.value,shipping=stage==='shipped'
  f.querySelector('#planned').hidden=stage!=='scheduled'
  f.elements.ship_on.required=stage==='scheduled'
  f.elements.ship_on.disabled=stage!=='scheduled'
  const group=f.querySelector('#dispatch')
  group.hidden=group.disabled=!shipping
  summary.hidden=!shipping||!picker
  if(summary.hidden)return
  let sent=0
  rows.forEach((el,k)=>{
   const qty=el.querySelector('[type=number]'),day=el.querySelector('[type=date]')
   qty.disabled=!boxes[k].checked
   const n=qty.disabled?0:Number(qty.value),missing=n-Number(el.dataset.available)
   day.parentNode.hidden=day.disabled=missing<=0
   day.parentNode.firstElementChild.textContent='Received at China depot · '+missing+(missing===1?' unit':' units')
   day.max=f.elements.at.value.slice(0,10)||stamp().slice(0,10)
   sent+=n
  })
  const left=o.receiving.dispatch.pending-sent
  summary.textContent=sent+' selected · '+Math.max(0,left)+' pending'
  picker.querySelector('[aria-live]').textContent=left<0?'Check the quantities above.':sent+' shipping now · '+left+' not yet shipped'
  all.textContent=boxes.every(x=>x.checked)?'Clear selection':'Select all'
  all.hidden=!boxes.length
 }
 if(all)all.onclick=()=>{const check=!boxes.every(x=>x.checked);boxes.forEach(x=>x.checked=check);refresh()}
 f.addEventListener('input',refresh)
 f.elements.stage.onchange=refresh
 refresh()
 return (day,clock,note)=>{
  const data={action:'dispatch',revision:o.receiving.dispatch.revision,parcel_id:r?.id||'new',day,clock,note}
  if(!boxes.some(x=>x.checked))return fail('Select the items that shipped in this parcel.')
  rows.forEach((el,k)=>{
   if(!boxes[k].checked)return
   const day=el.querySelector('[type=date]'),key=el.dataset.key
   data['allocation['+key+']']=el.querySelector('[type=number]').value
   if(!day.disabled)data['receipt['+key+']']=day.value
  })
  commit(data)
 }
}
