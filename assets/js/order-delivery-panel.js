// Existing Order Details pane; no payment mutation is performed by this component.
// Only default an eligible driver returned by the server; never select a different person.
export function defaultDeliveryDriverId(drivers){
 const matches=(drivers||[]).filter(d=>Number(d.id)===18); // Verified Moses employee ID.
 return matches.length===1&&Number(matches[0].id)>0?Number(matches[0].id):0;
}
export async function renderDelivery(order,editPayment,host,api,remember,paint){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=n=>n==null?'Not available':'N$ '+(Number(n)/100).toFixed(2);
 const local=v=>{if(!v)return 'Not recorded';const raw=String(v).replace(' ','T'),d=new Date(raw+(/[zZ]|[+-]\d\d:\d\d$/.test(raw)?'':'Z'));return Number.isNaN(+d)?'Not recorded':new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Windhoek',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(d);};
 const day=v=>v?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(v+'T12:00:00Z')):'Not scheduled';
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Windhoek'}).format(new Date());
 const button=(text,attrs='')=>'<button type="button" class="orders-tools-button" '+attrs+'>'+esc(text)+'</button>';
 const icon=name=>'<i data-lucide="'+name+'" aria-hidden="true"></i>';
 const title=(name,ico)=>'<h4>'+icon(ico)+esc(name)+'</h4>';
 const card=(name,ico,body)=>'<section class="order-panel-card">'+title(name,ico)+body+'</section>';
 const id=String(order.id);let state,job,quote,selected=0,busy=false,reading=false,readId=0,disposed=false,key=crypto.randomUUID(),signature='',draftDirty=false,paymentReview=false,paymentRevision='';
 const pane=document.createElement('section');pane.className='oc-page oc-redesign';host.replaceChildren(pane);
 pane.innerHTML='<div data-summary></div><div class="oc-accountability" data-accountability></div><div data-attempts></div><form><div class="oc-layout"><div data-details></div><div class="oc-right"><div data-options></div><div data-progress aria-live="polite"></div></div></div><div data-saved></div><p role="alert" data-error></p><footer class="oc-actions"></footer></form>';
 const $=s=>pane.querySelector(s),form=$('form'),error=$('[data-error]');
 const isPaid=()=>!!state.order_summary?.board_paid;
 const paymentLabel=v=>({verified:'Paid',cod:'Collect on delivery',pending:'Payment pending'}[v]||v||'Not recorded');
 const paintIcons=()=>window.lucide?.createIcons({root:pane});
 const timePerson=(record)=>record?esc(record.actor||'Employee not recorded')+' · '+esc(local(record.created_at)):'Not recorded';
 function summary(){const s=state.order_summary||quote||{},paid=isPaid(),financial=s.collect_cents===0;
  $('[data-summary]').innerHTML='<section class="order-panel-card oc-top"><div>'+title((s.order_number||order.order_number)+' · '+(s.customer_name||order.customer_name),'clipboard')+'<div class="oc-payment-line"><label class="oc-check"><input type="checkbox" data-paid '+(paid?'checked':'')+' aria-label="Verify order payment">Paid</label><span class="oc-secondary">'+esc(s.payment_method||'Method not recorded')+'</span><span class="oc-badge '+(paid?'is-green':'')+'">'+(paid?'Paid':financial?'Payment recorded in POS':'Payment upon delivery')+'</span></div><details><summary>Order contents ('+(state.order_items||order.items||[]).length+')</summary><ul>'+(state.order_items||order.items||[]).map(i=>'<li>'+esc(i.quantity)+' × '+esc(i.product_name)+'</li>').join('')+'</ul></details></div><dl class="oc-totals">'+[['Order total',s.total_cents],['Paid',s.paid_cents],['Outstanding',s.collect_cents]].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+money(v)+'</dd></div>').join('')+'</dl>'+button('Edit / Verify Payment','data-payment')+(s.payment_notice?'<p role="status" class="oc-secondary">'+esc(s.payment_notice)+'</p>':'')+(s.payment_error?'<p role="alert">'+esc(s.payment_error)+'</p>':'')+'</section>';
  const p=state.packing||{};$('[data-accountability]').innerHTML='<div>'+icon('package')+'<span><strong>Packed By</strong><br>'+esc(p.name||p.state||'Packing evidence not recorded')+(p.at?' · '+esc(local(p.at)):'')+'</span></div><div>'+icon('calendar-clock')+'<span><strong>Arranged By</strong><br>'+(job?timePerson(job.arrangement):'Recorded automatically when sent')+'</span></div>';
 }
 function progress(){let n=!job||job.status==='cancelled'?-1:job.delivered_at?3:job.status==='out_for_delivery'?2:Number(job.picked_up)?1:0;
  const steps=['Awaiting Collection','Collected by Driver','Out for Delivery','Delivered'];
  $('[data-progress]').innerHTML=card('Delivery Status','route','<ol class="oc-progress">'+steps.map((t,i)=>'<li class="'+(i<=n?'is-reached ':'')+(i===n?'is-current':'')+'" '+(i===n?'aria-current="step"':'')+'><span></span>'+t+'</li>').join('')+'</ol>'+(job?'<p class="oc-secondary">'+esc(job.status==='cancelled'?'Cancelled — retained in history':job.status==='failed'?'Delivery issue — follow-up required':job.acceptance_status)+'</p>':'<p class="oc-secondary">Not arranged yet</p>'));
 }
 function reviewPanel(review){
  if(review.error)return '<p class="oc-next" role="alert">'+esc(review.error)+'</p>';
  const due=review.collect_cents;
  const items=(state.order_items||[]).map(i=>'<li>'+esc(i.quantity)+' × '+esc(i.product_name)+'</li>').join('');
  return '<div class="oc-next" data-review role="region" aria-label="Review changed order">'+
   '<strong>Order changed before handover</strong><p>Previous total '+money(review.previous_total_cents)+' → Revised total <strong>'+money(review.total_cents)+'</strong></p>'+
   (items?'<ul>'+items+'</ul>':'')+
   '<p>Paid '+money(review.paid_cents)+' · <strong>Driver to collect '+money(due)+'</strong></p>'+
   '<p>'+(due===0?'Check that the customer has paid the full revised amount, including any additions.':'Check the packed items and the remaining payment.')+' Use Edit / Verify Payment above if the amount is wrong.</p>'+
   '<button type="button" class="orders-tools-button oc-primary" data-review-total="'+esc(review.verification)+'">Confirm revised total</button>'+
   '<p class="oc-secondary">You’ll confirm parcel handover separately.</p></div>';
 }
 function tracking(){if(!job){$('[data-saved]').replaceChildren();return;}
  const saved=$('[data-saved]'),draft=new Map([...saved.querySelectorAll('input,textarea,select')].map(e=>[e.name,{value:e.value,checked:e.checked}]));
  const expanded=new Set([...saved.querySelectorAll('details[open]')].map(e=>e.querySelector('summary')?.textContent));
  const focused=saved.contains(document.activeElement)?document.activeElement:null,focusName=focused?.name,selection=focused?.selectionStart;
const n=job.notification||{},h=job.handover,d=job.delivery_confirmation;
  const metadata=e=>e?.detail||e?.data||{};
  const history=(state.events||[]).map(e=>{const m=metadata(e);return '<article class="oc-entry"><strong>'+esc(e.event_type.replaceAll('_',' '))+'</strong> · '+timePerson(e)+(m.reason?'<p>'+esc(m.reason)+'</p>':'')+(m.note?'<p>'+esc(m.note)+'</p>':'')+(m.original_address?'<p>Original address: '+esc(m.original_address)+'</p>':'')+(m.address?'<p>Delivery address: '+esc(m.address)+'</p>':'')+(m.difference_cents!=null?'<p>Cash discrepancy: '+money(m.difference_cents)+'</p>':'')+'</article>';}).join('');
  const receipts=state.receipts||[],active=!['completed','cancelled','awaiting_reconciliation'].includes(job.status);
  const next=job.cod_followup_breached&&!job.cod_followup_resolved?'Front desk: overdue COD follow-up':job.status==='cancelled'?'Cancelled attempt — no further action':(job.delivery_confirmation?.data?.declaration_review||receipts.some(r=>r.status==='issue'))?'Front desk: resolve payment discrepancy':job.status==='awaiting_reconciliation'?'Front desk: verify money returned and reconcile':job.delivered_at?'Delivered — see payment status':job.tracking_version&&!job.acceptance?'Driver: accept assignment':!h?'Front desk: record parcel handover':!job.driver_collection?'Driver: confirm parcel collection':'Driver: complete delivery and record any payment collected';
  $('[data-saved]').innerHTML=card('Assignment & handover','clipboard-check','<dl class="oc-tracking">'+[
   ['Notification',esc(job.response_status||'Not recorded')],['Sent',local(n.notification_at)],['Seen',local(n.seen_at)],['Accepted',job.acceptance?local(job.acceptance.created_at):esc(job.acceptance_status||'Acceptance not recorded')],['Handed over by',h?timePerson(h):'Not yet recorded'],['Collected by',job.driver_collection?esc(job.driver_name)+' · '+local(job.driver_collection.created_at):'Driver confirmation not recorded'],['Received by',esc(d?.data?.received_by||'Not recorded')],['Delivered',local(job.delivered_at)],['Confirmation',esc(d?.data?.confirmation_method||'Not recorded')],['Confirmed by',d?timePerson(d):'Not recorded'],['Proof reference',esc(d?.data?.proof_reference||'Not recorded')],['COD follow-up due',local(job.cod_followup)],...(d?.data?.declaration_review?[['Payment declaration','Review required · actual '+money(d.data.declared_cents)+' · expected '+money(d.data.expected_cents)]]:[])
  ].map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'+(state.total_review?reviewPanel(state.total_review):'<p class="oc-next"><strong>Next action</strong><br>'+esc(next)+'</p>')+(active&&!h&&!state.total_review?'<div class="oc-inline">'+button('Confirm parcel handover','data-pickup aria-label="Confirm parcel handover"')+'</div>':'')+(active&&!state.total_review&&job.status==='ready'&&!job.custody?.exception?'<details><summary>Handover exception</summary><label>Authorisation reason<textarea name="exceptionReason" minlength="10" maxlength="500"></textarea></label>'+button('Authorise start exception','data-exception')+'</details>':'')+
   (job.status==='out_for_delivery'?'<details><summary>Manual delivery confirmation</summary><label>Received by<input name="recipient" maxlength="190"></label><label>Confirmation method<select name="confirmationMethod"><option value="recipient_confirmation">Recipient confirmation</option><option value="customer_call">Customer call</option><option value="signed_receipt">Signed receipt</option><option value="photo_reference">Photo reference</option></select></label><label>Proof reference<input name="proofReference" maxlength="500"></label><label>Reason and confirmation note<textarea name="deliveryReason" minlength="10" maxlength="500"></textarea></label><label class="oc-check"><input type="checkbox" name="deliveryConfirmed">I verified the delivery and recorded payment arrangement.</label>'+button('Confirm delivered','data-delivered')+'</details>':'')+
   '<a class="oc-link" href="../delivery/workspace.php?delivery='+Number(job.id)+'">Open delivery controls — reassign, amend or cancel</a>')+
   card('Payment & reconciliation','wallet',receipts.length?receipts.map(r=>'<div class="oc-entry">'+esc(r.payment_method)+' · '+money(r.expected_cents)+' · '+esc(r.status)+(state.can_reconcile&&r.status==='collected'?(String(r.payment_method).toLowerCase()==='cash'&&!Number(r.counted)?'<label>Money actually handed back (N$)<input type="number" name="count'+Number(r.id)+'" min="0" step=".01"></label>'+button('Record cash handover','data-count="'+Number(r.id)+'"'):button('Confirm reconciliation','data-reconcile="'+Number(r.id)+'"')):'')+'</div>').join(''):'No driver payment recorded. Order payment remains separate.')+
   '<details class="order-panel-card"><summary>Activity history · Namibia time</summary><div data-history>'+history+'</div>'+(state.more?button('Earlier events','data-more'):'')+'</details>';
  for(const el of saved.querySelectorAll('input,textarea,select')){const old=draft.get(el.name);if(old){el.value=old.value;el.checked=old.checked;}}
  for(const el of saved.querySelectorAll('details'))el.open=expanded.has(el.querySelector('summary')?.textContent);
  if(focusName){const el=[...saved.querySelectorAll('[name]')].find(e=>e.name===focusName);el?.focus({preventScroll:true});if(selection!=null&&el?.setSelectionRange)try{el.setSelectionRange(selection,selection);}catch{}}
 }
 function fields(){const q=job||quote,request=!job;
  $('[data-details]').innerHTML=card('Delivery Details','map-pin','<div class="oc-fields"><label>Driver'+(request?'<select name="driver" data-portal-custom-select data-portal-custom-select-native data-portal-select-variant="orders-delivery" required><option value="">Select driver</option>'+state.drivers.map(d=>'<option value="'+Number(d.id)+'">'+esc(d.full_name)+'</option>').join('')+'</select>':'<input readonly value="'+esc(job.driver_name)+'">')+'</label><label>Delivery date<input type="date" name="date" '+(request?'required min="'+today()+'"':'readonly')+' value="'+(job?.scheduled_date||today())+'"></label><label>Contact number<input type="tel" name="mobile" required '+(q.customer_mobile?'readonly':'')+' value="'+esc(q.customer_mobile)+'"></label><label>Payment arrangement'+(request?'<select name="terms" data-portal-custom-select data-portal-custom-select-native data-portal-select-variant="orders-delivery"><option value="'+(isPaid()?'verified':'')+'">'+(isPaid()?'Paid':'Select payment arrangement')+'</option>'+(!isPaid()?'<option value="cod">Collect on delivery</option>':'')+'</select>':'<input readonly value="'+esc(state.total_review?'Awaiting total review':paymentLabel(job.payment_arrangement))+'">')+'</label><label class="oc-wide">Delivery address<textarea name="address" maxlength="2000" required '+(request?'':'readonly')+'>'+esc(q.address)+'</textarea></label></div>');
  if(request){const driver=defaultDeliveryDriverId(state.drivers);if(driver)form.elements.driver.value=String(driver);}
  const requested=job?.requested_time?.end_at;
  $('[data-options]').innerHTML=card('Delivery Options','truck','<div class="oc-fields"><label class="oc-check"><input type="checkbox" name="urgent" '+(Number(q.urgent)?'checked':'')+' '+(request?'':'disabled')+'>Urgent delivery</label><label>Deliver Before (optional)'+(request?'<input type="time" name="preference">':'<input readonly value="'+esc(requested?local(requested):'No specific time')+'">')+'</label><label class="oc-wide">'+(state.total_review?'Previous driver notes':'Notes for driver')+'<textarea name="notes" maxlength="4000" '+(request?'':'readonly')+'>'+esc(request?quote.customer_instructions_clean||'':job.notes||'')+'</textarea></label></div><p class="oc-secondary">Customer-requested time, not a guaranteed deadline.</p>');
  $('.oc-actions').innerHTML=request?button('Cancel','data-cancel')+'<button type="submit" class="orders-tools-button oc-primary">Send to Driver</button>':'';
 }
 async function load(initial=false){if((reading&&!initial)||busy||!pane.isConnected)return;reading=true;const request=++readId;
  try{const next=await api('order-collection.php?review=1&ids='+id+(selected?'&attempt='+selected:''));if(request!==readId||busy||!pane.isConnected)return;
   const sign=JSON.stringify({...next,server_now:null}),changed=sign!==signature;signature=sign;const priorJob=job?.id;state=next;job=state.selected_job||state.jobs[id]||null;remember(id,state.jobs[id],state.can_arrange);paint();
   if(!state.can_arrange){error.textContent='You do not have permission to arrange delivery.';return;}
   if(!job&&(initial||!quote||paymentReview||next.payment_revision!==paymentRevision)){quote=(await api('front-api.php',{action:'quote',order:order.id},state.csrf)).result;paymentReview=false;paymentRevision=next.payment_revision;}
   if(!job&&quote){state.order_summary={...state.order_summary,...quote,board_paid:state.order_summary?.board_paid};delete state.order_summary.payment_error;}
   summary();progress();
   if(initial||priorJob!==job?.id){fields();tracking();draftDirty=false;}
   else if(changed){if(job)fields();else {const t=form.elements.terms;if(t){const value=isPaid()?'verified':t.value==='cod'?'cod':'';t.innerHTML=isPaid()?'<option value="verified">Paid</option>':'<option value="">Select payment arrangement</option><option value="cod">Collect on delivery</option>';t.value=value;t.dispatchEvent(new Event('change',{bubbles:true}));}}tracking();}
   const attempts=state.attempts||[];$('[data-attempts]').innerHTML=attempts.length?'<label class="oc-attempt">Delivery attempts<select data-attempt>'+(!state.jobs[id]?'<option value="0" '+(!selected?'selected':'')+'>Arrange a new attempt</option>':'')+attempts.map(a=>'<option value="'+Number(a.id)+'" '+(Number(job?.id)===Number(a.id)?'selected':'')+'>'+esc(a.public_reference)+' · '+esc(a.status)+' · '+local(a.created_at)+'</option>').join('')+'</select></label>':'';paintIcons();
  }catch(e){if(request===readId)error.textContent=e.message;}finally{if(request===readId)reading=false;}
 }
 pane.addEventListener('input',e=>{if(form.contains(e.target))draftDirty=true;});
 pane.addEventListener('change',async e=>{if(e.target.matches('[data-attempt]')){selected=Number(e.target.value);await load(true);}if(e.target.matches('[data-paid]')){e.target.checked=isPaid();paymentReview=true;editPayment(order.id);}});
 pane.onclick=async e=>{const b=e.target.closest('button');if(!b||busy)return;
  if(b.matches('[data-payment]')){editPayment(order.id);return;}if(b.matches('[data-cancel]')){document.querySelector('[data-panel-tab="details"]')?.click();return;}
  if(!job)return;let action,extra={};
  if(b.matches('[data-review-total]')){action='review_order_total';extra={verification:b.dataset.reviewTotal};}
  if(b.matches('[data-pickup]')){action='parcel_collected';extra={driver:job.driver_employee_id,confirmed:true,acceptance_event_id:Number(job.acceptance?.id||0)};}
  if(b.dataset.count){action='cash_handover';extra={receipt:b.dataset.count,amount:form.elements['count'+b.dataset.count].value};}
  if(b.dataset.reconcile){action='reconcile';extra={receipt:b.dataset.reconcile};}
  if(b.matches('[data-exception]')){action='handover_exception';extra={reason:form.elements.exceptionReason.value};}
  if(b.matches('[data-delivered]')){action='front_complete';extra={received_by:form.elements.recipient.value,confirmation_method:form.elements.confirmationMethod.value,proof_reference:form.elements.proofReference.value,reason:form.elements.deliveryReason.value,note:form.elements.deliveryReason.value,confirmed:form.elements.deliveryConfirmed.checked};}
  if(b.matches('[data-more]')){try{const before=state.events.at(-1)?.id,d=await api('order-collection.php?review=1&ids='+id+'&attempt='+job.id+'&before='+before);state.events.push(...d.events);state.more=d.more;tracking();}catch(x){error.textContent=x.message;}return;}
  if(!action)return;
  busy=true;b.disabled=true;error.textContent='';
  try{
   await api('front-api.php',{action,id:job.id,uuid:crypto.randomUUID(),...extra},state.csrf);
   draftDirty=false;busy=false;await load(true);
   if(action==='review_order_total')$('[data-pickup]')?.focus();
  }catch(x){
   busy=false;
   if(action==='review_order_total'||action==='parcel_collected')await load();
   error.textContent=x.message;
  }finally{busy=false;b.disabled=false;}
 };
 form.onsubmit=async e=>{e.preventDefault();if(busy||job||!form.reportValidity())return;if(!quote){await load();if(!quote)return;}busy=true;error.textContent='';const submit=form.querySelector('[type=submit]');submit.disabled=true;
  try{const terms=isPaid()?'verified':form.elements.terms.value;if(terms!=='verified'&&terms!=='cod'){error.textContent='Select a payment arrangement.';return;}
   const f=form.elements,payload={action:'arrange',tracking_version:1,order:order.id,driver:Number(f.driver.value),date:f.date.value,address:f.address.value,mobile:f.mobile.value,urgent:f.urgent.checked,notes:f.notes.value,board_terms:terms,preference_mode:f.preference.value?'before':'none',preference_date:f.date.value,preference_time:f.preference.value,verification:quote.verification};
   const nextKey=JSON.stringify(payload);if(form.dataset.payload&&form.dataset.payload!==nextKey)key=crypto.randomUUID();form.dataset.payload=nextKey;
   const res=await api('front-api.php',{...payload,uuid:key},state.csrf);if(!res.result?.id)throw Error('Delivery was not confirmed. Check saved status before retrying.');selected=Number(res.result.id);draftDirty=false;busy=false;await load(true);
  }catch(x){error.textContent=x.message;quote=null;busy=false;try{await load();if(job){draftDirty=false;fields();tracking();}}catch{} }finally{busy=false;if(submit.isConnected)submit.disabled=false;}
 };
 const interval=setInterval(()=>{if(!pane.isConnected){clearInterval(interval);document.removeEventListener('visibilitychange',visible);disposed=true;return;}if(!document.hidden&&!document.getElementById('order-payment-editor'))load();},10000);
 const visible=()=>{if(!disposed&&!document.hidden)load();};document.addEventListener('visibilitychange',visible);
 await load(true);
}
