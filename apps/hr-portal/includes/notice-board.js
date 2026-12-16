(() => {
'use strict'
const script=document.currentScript
const popup=script.dataset.popup==='1'
const driver=script.dataset.driver==='1'
const selfService=!popup&&location.pathname.endsWith('/self-service.php')
const base=new URL('../',script.src)
const url=path=>new URL(path,base).href
const host=popup?document.createElement('div'):document.getElementById('hr-notice-board')
if(!host || host.shadowRoot)return
if(popup)document.body.append(host)
// Isolate the HR typography and controls from both application shells.
const root=host.attachShadow({mode:'open'})
root.innerHTML=`<link rel="stylesheet" href="${new URL('notice-board.css',script.src).href}?v=feedback1">
<svg style="position:absolute;width:0;height:0" aria-hidden="true"><symbol id="iMegaphone" viewBox="0 0 24 24"><path d="M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><path d="M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14"/><path d="M8 6v8"/></symbol><symbol id="iX" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></symbol><symbol id="iPlus" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></symbol><symbol id="iUsers" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/></symbol><symbol id="iChevronDown" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol><symbol id="iEye" viewBox="0 0 24 24"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></symbol><symbol id="iClipboardCheck" viewBox="0 0 24 24"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/></symbol><symbol id="iListChecks" viewBox="0 0 24 24"><path d="M13 5h8"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/></symbol><symbol id="iMessageSquare" viewBox="0 0 24 24"><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/></symbol><symbol id="iLockKeyhole" viewBox="0 0 24 24"><circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/></symbol><symbol id="iChevronRight" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol><symbol id="iChevronLeft" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol><symbol id="iArrowRight" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></symbol><symbol id="iCheck" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol><symbol id="iClock3" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6h4"/></symbol><symbol id="iCalendarClock" viewBox="0 0 24 24"><path d="M16 2v3"/><path d="M17 15.5v1.7l1 .625"/><path d="M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935"/><path d="M3 9h9.873"/><path d="M8 2v3"/><circle cx="17" cy="17" r="5"/></symbol></svg><div id="boardContent"></div><dialog id="layer" aria-labelledby="dialogTitle"><div id="panel" class="panel"></div></dialog>
<template id="art">
<svg viewBox="0 0 184 100" class="leaves" aria-hidden="true">
<g fill="#4e9166" opacity=".55">
<path d="M101 112Q90 56 21 55Q40 109 101 112"/><path d="M134 78Q81 54 90 -12Q141 14 134 78"/><path d="M128 87Q145 39 198 45Q190 84 128 87"/><path d="M140 36Q139 -12 190 -29Q187 19 140 36"/>
</g><g stroke="#abce9e" fill="none" stroke-width="1.15" opacity=".44"><path d="M98 115Q133 87 141 33L163 6M131 77Q112 56 99 10M129 86Q155 64 180 56M99 110Q78 84 37 64"/><path d="M113 46L114 25M122 63L101 50M147 73L163 74M164 63L167 54M72 85L65 71M78 90L55 88"/></g></svg>
</template>
`
const $=s=>root.querySelector(s),safe=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
let clockOffset=0,drafts=[],data=[],staff=[],admin=false,token='',tab=0,position=0,mode='',list=[],flash='',busy=false,offset=0,refreshTimer
const dateAt=()=>new Date(Date.now()+offset).toISOString().slice(0,16)
const iso=s=>s.replace(' ','T').slice(0,16)
const when=s=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(iso(s)+'Z'))+' · '+s.slice(11,16)
const due=n=>when(n.due),future=n=>n.scheduled
const latest=n=>n.tries?.[n.tries.length-1]
function result(n,r=n){
 const attempt=latest(r)
 if(r.running)return 'In progress'
 if(!attempt)return 'Pending'
 if(n.seconds)return attempt.right+'/'+(n.count||n.questions.length)+' · '+elapsed(attempt.elapsedMs)
 if(n.kind==='Quiz')return (attempt.score>=n.pass?'Passed':r.done?'Not passed':'Try again')+' · '+attempt.score+'%'
 if(n.kind==='Choice')return n.options[attempt.picks[0]]
 return n.kind==='Task'?'Completed':'Acknowledged'
}
// The HR board shows authoritative attempt times. Never run a countdown from page load.
const activityTime=ms=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Windhoek',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(ms)
const eventTime=stamp=>stamp.slice(11,19)
function canReview(n,person){
 return admin&&n.kind==='Quiz'&&!n.scheduled&&person.tries.length>0
}
function reviewButton(n,person){
 // A running attempt is separate from the server's submitted history.
 if(!canReview(n,person))return ''
 return `<button type="button" class="textlink viewAnswers" data-do="viewAnswers" data-id="${n.id}" data-employee="${person.employeeId}" aria-haspopup="dialog" aria-label="View answers for ${safe(person.name)}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iEye"/></svg>View answers</button>`
}
const answerText=(q,value)=>safe(String.fromCharCode(65+value)+'. '+q.options[value])
async function loadFeedback(n,person,container){
 // Keep the result local to this review, even if HR opens another employee while it loads.
 container.innerHTML='<li class="mini">Loading feedback…</li>'
 try{
  const response=await fetch(url(`notice-board.php?api=1&feedback=${n.id}&employee=${person.employeeId}`),
   {credentials:'same-origin',cache:'no-store',redirect:'error'})
  if(!response.ok)throw new Error()
  const {choices}=await response.json()
  if(choices!==null&&(!Array.isArray(choices)||choices.length!==n.reflections.length))throw new Error()
  container.innerHTML=n.reflections.map((q,i)=>{
   const value=choices?.[i]
   const empty=choices===null?'Not submitted':'Skipped'
   return `<li class="reviewItem"><small>Question ${n.questions.length+i+1}</small>
    <h3>${safe(q.title)}</h3>
    <p>${value==null?empty:`<b>Selected</b>${answerText(q,value)}`}</p></li>`
  }).join('')
 }catch{
  container.innerHTML='<li class="mini">Couldn’t load feedback. <button type="button" class="textlink">Try again</button></li>'
  container.querySelector('button').onclick=()=>loadFeedback(n,person,container)
 }
}
function reviewAnswers(n,person){
 if(!canReview(n,person))return
 mode='answers'
 const tries=person.tries
 const attempts=tries.length>1?`<label>Submitted attempt<select id="reviewAttempt">${tries.map((run,i)=>
  `<option value="${i}" ${i===tries.length-1?'selected':''}>Attempt ${i+1} · ${safe(when(run.at))}</option>`
 ).join('')}</select></label>`:''
 openPanel(`<div class="note answerReview">
  <p class="mini">HR only · ${safe(n.title)}</p>
  <div class="between"><h2>${safe(person.name)}</h2><strong id="reviewScore"></strong></div>
  ${attempts}<div id="reviewBody"></div>
 </div><div class="controls"><button class="btn" type="button" data-do="close">Close</button></div>`)
 $('#dialogTitle').textContent='Answer review'
 const draw=()=>{
  const run=tries[$('#reviewAttempt')?.value??tries.length-1]
  const total=n.questions.length
  const rows=n.questions.map((q,i)=>{
   const pick=run.picks[i],blank=pick==null,correct=pick===q.correct
   return `<li class="reviewItem ${correct?'correct':blank?'blank':'wrong'}">
    <div class="between"><small>Question ${i+1}</small>
     <span class="badge">${correct?'Correct':blank?'Unanswered':'Incorrect'}</span></div>
    <h3>${safe(q.title)}</h3>
    <p class="selected"><b>Selected</b>${blank?'No answer':answerText(q,pick)}</p>
    ${correct?'':`<p class="key"><b>Correct answer</b>${answerText(q,q.correct)}</p>`}
   </li>`
  })
  const right=run.right??n.questions.filter((q,i)=>run.picks[i]===q.correct).length
  // The optional questionnaire follows the final attempt only.
  const feedback=person.done&&run===tries[tries.length-1]&&n.reflections?.length
  $('#reviewScore').textContent=right+'/'+total
  $('#reviewBody').innerHTML=`<p class="mini">${run.auto?'Time expired':'Submitted'} · ${safe(when(run.at))} CAT${n.seconds?' · '+elapsed(run.elapsedMs):''}</p>
   ${right<total||feedback?`<div class="reviewFilter" role="group" aria-label="Filter questions">
    <button aria-pressed="true" type="button">All${feedback?'':` (${total})`}</button>
    ${right<total?`<button data-filter="missed" aria-pressed="false" type="button">Missed (${total-right})</button>`:''}
    ${feedback?'<button data-filter="feedback" aria-pressed="false" type="button">Feedback</button>':''}
   </div>`:''}
   <ol class="reviewList">${rows.join('')}</ol>
   ${feedback?`<section class="reviewFeedback">
    <h3>Optional feedback – unscored</h3>
    <ol start="${total+1}" aria-live="polite"></ol>
   </section>`:''}`
  const optional=$('.reviewFeedback')
  if(optional)void loadFeedback(n,person,optional.querySelector('ol'))
  const buttons=root.querySelectorAll('.reviewFilter button')
  buttons.forEach(button=>button.onclick=()=>{
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
   const filter=button.dataset.filter
   $('.reviewList').hidden=filter==='feedback'
   $('.reviewList').classList.toggle('missedOnly',filter==='missed')
   if(optional)optional.hidden=filter==='missed'
  })
 }
 draw()
 if(attempts)$('#reviewAttempt').onchange=draw
}
function activity(n){
 const completed=n.people.filter(r=>r.done).length
 const active=n.people.filter(r=>r.running).length
 return `<section class="attendance" aria-label="Quiz activity"><div class="between"><b>Quiz activity</b><small data-sync>Live · CAT</small></div>
 <p class="mini">${completed} of ${n.people.length} completed · ${active} in progress</p>
 ${n.people.map(r=>{
  const run=r.running||latest(r),started=run?.startedMs
  const events=[]
  if(r.shownAt)events.push('Pop-up shown '+eventTime(r.shownAt))
  if(r.openedAt)events.push('Opened '+eventTime(r.openedAt))
  if(started)events.push('Started '+activityTime(started))
  if(run?.submittedMs)events.push((run.auto?'Time expired ':'Submitted ')+activityTime(run.submittedMs))
  if(!events.length&&!n.scheduled)events.push(r.reminderAt?'Reminder queued · No open recorded':'No open recorded')
  const label=n.scheduled?'Scheduled':r.running?'In progress':r.done?'Completed':started?'Retry available':r.openedAt?'Opened':r.shownAt?'Pop-up shown':'Not started'
  const detail=r.running?`<strong data-deadline="${r.running.deadlineMs}"></strong>`:
   run?`<strong>${run.right}/${n.questions.length}</strong><small>${elapsed(run.elapsedMs)} elapsed</small>`:''
  return `<div class="attendanceRow"><div><b>${safe(r.name)}</b><small>${events.join(' · ')}</small>${reviewButton(n,r)}</div>
   <div><span class="${r.done?'badge':'muted'}">${label}</span>${detail}</div></div>`
 }).join('')}</section>`
}
function updateTimers(){
 if(!admin)return
 root.querySelectorAll('[data-deadline]').forEach(el=>{
  const left=Math.max(0,Math.ceil((Number(el.dataset.deadline)-Date.now()-clockOffset)/1000))
  el.textContent=left?duration(left)+' left':'Checking result…'
 })
}
let reporting=false
async function liveProgress(){
 if(!admin||mode||busy||reporting||document.hidden||!data.some(n=>n.seconds&&!n.scheduled&&!n.standings.complete))return
 reporting=true
 const previous=data
 try{
  const response=await fetch(url('notice-board.php?api=1&progress=1'),{credentials:'same-origin',cache:'no-store',redirect:'error'})
  const next=await response.json()
  if(!response.ok||!next.admin||!Array.isArray(next.items))throw new Error()
  if(mode||busy||previous!==data)return
  clockOffset=next.nowMs-Date.now()
  if(JSON.stringify(next.items)!==JSON.stringify(data)){
   const expanded=Array.from(root.querySelectorAll('article[data-notice] details[open]'),el=>[el.closest('article').dataset.notice,Array.from(el.closest('article').querySelectorAll('details')).indexOf(el)])
   data=next.items
   drafts=next.drafts;staff=next.staff;token=next.token
   render()
   for(const [id,i] of expanded){
    const el=root.querySelectorAll(`article[data-notice="${id}"] details`)[i]
    if(el)el.open=true
   }
  }
  root.querySelectorAll('[data-sync]').forEach(el=>el.textContent='Updated '+activityTime(next.nowMs)+' CAT')
 }catch{
  root.querySelectorAll('[data-sync]').forEach(el=>el.textContent='Offline · Retrying')
 }finally{reporting=false}
}
async function recordActivity(action,id,reservation){
 try{
  const response=await fetch(url(driver?'portal-login.php?hr_board=driver':popup?'portal-login.php?hr_board=peek':'notice-board.php?api=1'),{
   method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',keepalive:true,
   headers:{'Content-Type':'application/json','X-HR-Notice-Token':token},body:JSON.stringify({action,id,reservation})
  })
  return response.ok&&(await response.json()).ok===true
 }catch{return false}
}
function recordOpen(n){
 const begin=$('#begin')
 const visible=()=>{
  if(begin!==$('#begin')||!$('#layer').open)return
  if(document.hidden){document.addEventListener('visibilitychange',visible,{once:true});return}
  void recordActivity('opened',n.id)
 }
 visible()
}
const seen=new Set()
const noticeKey=n=>['hr-notice',script.dataset.session,n.id,n.release,n.reminder||''].join(':')
function wasShown(n){
 const key=noticeKey(n)
 try{if(sessionStorage.getItem(key))return true}catch{}
 return seen.has(key)
}
function markShown(n){
 const key=noticeKey(n);seen.add(key)
 try{sessionStorage.setItem(key,'1')}catch{}
}
function popupBlocked(){
 return document.hidden||mode||Array.from(document.querySelectorAll('dialog[open], [aria-modal=true]:not([hidden])')).some(el=>el.getClientRects().length)
}
let checkingPopup=false
async function checkPopup(){
 if(checkingPopup||busy||popupBlocked())return
 checkingPopup=true
 try{
  let pending
  if(popup){
   if(!await request()||popupBlocked())return
   pending=data.filter(n=>!wasShown(n))
  }else{
   // Staff may go directly to HR without a linked Business Portal session.
   const response=await fetch(url('notice-board.php?api=1&invites=1'),{credentials:'same-origin',cache:'no-store',redirect:'error'})
   if(!response.ok)return
   const notices=await response.json()
   if(popupBlocked()||busy||notices.admin)return
   pending=notices.items.filter(n=>n.timedInvite)
  }
  if(!pending.length)return
  const quiz=pending.find(n=>n.timedInvite)
  let reservation
  if(quiz){
   reservation=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
   if(!await recordActivity('reservePopup',quiz.id,reservation)||popupBlocked())return
  }
  list=quiz?[quiz]:pending;position=0;mode='employee';display()
  if(quiz)void recordActivity('shownPopup',quiz.id,reservation)
 }catch{
  // A missed check is retried on focus or at the next interval.
 }finally{checkingPopup=false}
}
function groupsForMe(){
 return [data.filter(n=>!future(n)&&!n.done),data.filter(future).reverse(),
  data.filter(n=>n.done).sort((a,b)=>b.done.localeCompare(a.done))]
}
function render(){
 if(popup)return
 if(driver)host.hidden=!data.length
 $('#boardContent').innerHTML=admin?board():`<div class="employee"><section class="card">${noticePanel(groupsForMe())}</section>
 <p class="mini" style="margin-top:12px">Times shown in Windhoek time (CAT).</p></div>`
 updateTimers()
 flash=''
}
function openPanel(content){
 $('#panel').innerHTML=`<div class="cover">${$('#art').innerHTML}<span class="icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iMegaphone"/></svg></span><div><small>Hambelela Organic</small><h1 id="dialogTitle">HR Notice Board</h1></div><button data-do="close" aria-label="Close" class="close"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iX"/></svg></button></div>${content}<div hidden role="alert" id="problem"></div>`
 if(!$('#layer').open)$('#layer').showModal()
 $('#layer').scrollTop=0
 $('.close').focus({preventScroll:true})
}
function closePanel(){
 stopClock()
 mode=''
 $('#layer').close()
 $('#panel').innerHTML=''
}
function errorMessage(text){
 if(mode){
  const alert=$('#problem')
  alert.textContent=text;alert.hidden=false;alert.scrollIntoView({block:'nearest'})
 }else if(!popup){
  $('#boardContent').innerHTML=`<p class="toast" role="alert">${safe(text)} <button data-do="refresh">Retry</button></p>`
 }
}
async function request(payload){
 if(busy)return false
 busy=true
 try{
  const endpoint=driver?'portal-login.php?hr_board=driver':popup?'portal-login.php?hr_board=peek':'notice-board.php?api=1'
  const response=await fetch(url(endpoint),{
   keepalive:payload?.action==='answer',credentials:'same-origin',cache:'no-store',redirect:'error',
   ...(payload?{method:'POST',headers:{'Content-Type':'application/json','X-HR-Notice-Token':token},body:JSON.stringify(payload)}:{})
  })
  const result=await response.json()
  if(!response.ok){errorMessage(result.error||'Refresh the HR Portal and try again.');return false}
  if(!Array.isArray(result.items))throw new Error()
  drafts=result.drafts||[];clockOffset=result.nowMs-Date.now()
  data=result.items;admin=result.admin;staff=result.staff||[];token=result.token
  offset=Date.parse(result.now.replace(' ','T')+'Z')-Date.now()
  clearTimeout(refreshTimer)
  const first=data.filter(future).map(n=>Date.parse(n.release.replace(' ','T')+'Z')-Date.now()-offset)
  for(const notice of data)if(notice.running)first.push(notice.running.deadlineMs-result.nowMs)
  if(!popup&&first.length)refreshTimer=setTimeout(checkSchedule,Math.min(2147480000,Math.max(500,Math.min(...first)+1000)))
  return true
 }catch(e){errorMessage('Could not confirm the latest notices. Refresh the page before retrying.');return false}
 finally{busy=false}
}
async function checkSchedule(){
 if(busy||mode&&mode!=='scheduled'){refreshTimer=setTimeout(checkSchedule,5000);return}
 if(await request()){if(mode==='scheduled')closePanel();render()}
}
function whoMatches(who){
 return staff.filter(p=>who==='employee:'+p.id||(!p.directOnly&&(who==='all'||(p.department&&who==='department:'+p.department))))
}
function answerKey(n){
 return `<details class="quizKey"><summary>Private answer key</summary>
 ${n.questions.map((q,i)=>`<div class="answer"><b>${i+1}. ${safe(q.title)}</b><p>${q.correct==null?'Pending verification':safe(q.options[q.correct])}</p>${q.note?`<small>${safe(q.note)}</small>`:''}</div>`).join('')}
 ${(n.reflections||[]).map((q,i)=>`<p class="mini">${n.questions.length+i+1}. ${safe(q.title)} · Optional, unscored</p>`).join('')}</details>`
}
function publicResult(result,expanded=false){
 if(!result)return ''
 return `<details class="quizKey" ${expanded?'open':''}><summary>Winner and correct answers</summary>
 <div class="deadline">Winner · ${safe(result.winner)}</div>${result.answers.map((q,i)=>
  `<div class="answer"><b>${i+1}. ${safe(q.question)}</b><p>${safe(q.answer)}</p></div>`).join('')}</details>`
}
function revealControls(n){
 if(n.announcementId)return `<p class="mini">${n.publishedResult?'Results published · '+safe(n.publishedResult.winner):'Results announcement withdrawn'}</p>`
 if(n.scheduled)return ''
 if(!n.review)return `<div class="between"><p class="mini">Results stay private until everyone finishes and you confirm.</p><button type="button" class="textlink" data-do="refresh">Refresh results</button></div>`
 return `<button type="button" class="btn primary" data-do="reviewWinner" data-id="${n.id}">Confirm Winner &amp; Reveal Answers</button>`
}
function reviewWinner(n){
 mode='reviewWinner'
 const s=n.standings
 const tied=s.exactTie
 const choose=tied?`<label>Exact tie · Choose the winner<select required name="winner"><option value="">Select a tied employee</option>
  ${s.leaders.map((name,i)=>`<option value="${s.leaderIds[i]}">${safe(name)}</option>`).join('')}</select></label>`:
  `<input type="hidden" name="winner" value="${s.leaderIds[0]}">`
 openPanel(`<form id="revealForm"><div class="note stack"><h2>Review quiz results</h2>
  <b>${safe(n.title)}</b>${choose}<div id="winnerPreview"></div>
  <p class="copy">This will announce the winner’s name and all ${n.questions.length} correct answers to the ${n.people.length} quiz participants. Scores, times and rankings stay private.</p>
  <details><summary>Review correct answers</summary>${n.questions.map((q,i)=>`<div class="answer"><b>${i+1}. ${safe(q.title)}</b><p>${safe(q.options[q.correct])}</p></div>`).join('')}</details>
  <label class="choice"><input type="checkbox" required name="approve">I confirm the winner and approve sharing these answers.</label></div>
  <div class="controls"><button type="button" class="btn" data-do="close">Cancel</button><button class="btn primary" disabled>Publish results</button></div></form>`)
 const form=$('#revealForm'),{winner,approve}=form.elements,submit=form.querySelector('.primary')
 function update(){
  const person=n.people.find(p=>p.employeeId===Number(winner.value))
  const best=person?.tries.slice().sort((a,b)=>b.right-a.right||a.elapsedMs-b.elapsedMs)[0]
  $('#winnerPreview').innerHTML=best?`<div class="answer"><b>Winner · ${safe(person.name)}</b><p>${best.right}/${n.questions.length} · ${elapsed(best.elapsedMs)}</p></div>`:''
  submit.disabled=!best||!approve.checked
 }
 winner.onchange=()=>{approve.checked=false;update()}
 approve.onchange=update
 update()
 form.onsubmit=async e=>{
  e.preventDefault()
  if(busy||submit.disabled||!approve.checked||!winner.value)return
  submit.disabled=true
  if(await request({action:'reveal',id:n.id,review:n.review,winnerId:Number(winner.value),confirmed:true})){
   closePanel();flash='Winner and correct answers published to quiz participants.';render()
   host.scrollIntoView({block:'start'})
  }else update()
 }
}
function contest(n){
 const archived=n.previousResults?`<details><summary>Previous round · excluded from results</summary>
 ${n.people.map(p=>{
  const r=n.previousResults[p.employeeId]
  return `<p class="mini">${safe(p.name)} · ${r?`${r.right}/${n.questions.length} · ${elapsed(r.elapsedMs)}`:'No attempt'}</p>`
 }).join('')}</details>`:''
 const s=n.standings
 const label=s.exactTie?'Exact tie · HR decision required':s.complete?'Winner':'Currently leading'
 const head=s.leaders.length&&!n.announcementId?`<div class="answer"><b>${label}</b><p>${s.leaders.map(safe).join(' · ')}</p></div>`:''
 return `<div class="deadline">${n.questions.length} questions · ${duration(n.seconds)} per attempt · Highest score, then fastest time</div>
 ${head}${revealControls(n)}${archived}${n.adminNote?`<p class="mini">${safe(n.adminNote)}</p>`:''}${answerKey(n)}${n.reflections?.length?`<details><summary>Optional feedback</summary>
 ${n.reflections.map((q,k)=>`<div class="answer"><b>${safe(q.title)}</b>${q.options.map((o,i)=>`<p>${safe(o)} · ${n.feedback?.[k]?.[i]||0}</p>`).join('')}</div>`).join('')}</details>`:''}`
}
function draftCards(){
 return drafts.map((d,i)=>{
  const people=whoMatches(d.who),ready=people.length&&d.questions.every(q=>q.correct!=null)
  return `<article class="card"><div class="between"><span class="badge">Draft · HR only</span><button class="textlink" data-do="editDraft" data-id="${i}">Edit quiz</button></div>
   <h2>${safe(d.title)}</h2><p class="copy">${safe(d.body)}</p>
   <div class="deadline">${d.questions.length} scored · ${d.seconds?duration(d.seconds):'Untimed'} · ${d.limit} attempt${d.limit===1?'':'s'}</div>
   ${d.adminNote?`<p class="mini">${safe(d.adminNote)}</p>`:''}
   <p class="copy">Eligible recipients (${people.length}) · ${people.map(p=>safe(p.name)).join(', ')}</p>
   ${answerKey(d)}
   ${ready?`<button class="btn primary" data-do="scheduleDraft" data-id="${i}">Schedule quiz</button>`:'<p class="mini">Confirm the answer key and audience before scheduling.</p>'}</article>`
 }).join('')
}
function scheduleDraft(d){
 mode='scheduleDraft'
 const people=whoMatches(d.who)
 openPanel(`<form id="schedule"><div class="note stack"><h2>${safe(d.title)}</h2>
  <p>${people.length} eligible · ${people.map(p=>safe(p.name)).join(', ')}</p>
  <label>Publication date and time (CAT)<input required name="release" type="datetime-local"></label>
  <p class="mini">Check the list before scheduling. Only these employees will see the notice.</p></div>
  <div class="controls"><button class="btn" type="button" data-do="close">Cancel</button><button class="btn primary">Schedule quiz</button></div></form>`)
 $('#schedule').onsubmit=async e=>{
  e.preventDefault()
  if(await request({action:'release_draft',draftId:d.draftId,revision:d.revision,release:e.target.elements.release.value,expectedAudience:people.map(p=>+p.id)})){
   closePanel();flash='Quiz scheduled.';render()
  }
 }
}

function board(){
 return `<section class="hr"><div class="between"><h1>Staff notices</h1><button class="btn primary" data-do="new"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iPlus"/></svg> New notice</button></div>
 <p class="muted intro">Schedule announcements, tasks and quizzes in Windhoek time (CAT).</p>
 <div class="stack">${flash?`<div role="status" class="toast">${flash}</div>`:''}${draftCards()}${data.map((n,i)=>{
 const count=n.people.filter(r=>r.done).length
 return `<article class="card" data-notice="${n.id}"><div class="between">${badge(n)} <small>${future(n)?'Upcoming · ':''}${when(n.release)} CAT</small></div>
 <h2>${safe(n.title)}</h2><div class="meta"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iUsers"/></svg> ${safe(n.audience)} · ${n.people.length} assigned${n.due?' · Due '+due(n):''}</div>
 <p class="copy">${safe(n.body)}</p>${n.seconds?contest(n):n.kind==='Quiz'?answerKey(n):publicResult(n.quizResult)}${n.seconds?activity(n):`<details><summary><span class="progress"><span style="width:${count/n.people.length*100}%"></span></span>${count} of ${n.people.length} ${n.kind==='Task'?'completed':n.kind==='Announcement'?'acknowledged':'responded'} <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronDown"/></svg></summary>
 ${n.people.map(r=>`<div class="person between"><div><b>${safe(r.name)}</b>${reviewButton(n,r)}</div><span class="${r.done?'badge':'muted'}">${future(n)?'Scheduled':safe(result(n,r))} ${latest(r)?' · '+when(latest(r).at):''}</span></div>`).join('')}</details>`}
 <div class="between" style="margin-top:14px"><button data-do="preview" data-id="${i}" class="textlink"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iEye"/></svg> Preview notice</button><button class="textlink" data-do="withdraw" data-id="${i}">Withdraw</button></div>
 ${future(n)?`<button class="btn" data-do="publish" data-id="${i}">Publish now</button>`:''}</article>`
 }).join('')||(drafts.length?'':'<div class="card">No active notices. Select New notice to create one.</div>')}</div></section>`
}
function peopleOptions(){
 const departments=[...new Set(staff.map(p=>p.department).filter(Boolean))].sort()
 return `<option value="">Choose recipients</option><option value="all">All staff (${whoMatches('all').length})${staff.some(p=>p.directOnly)?' · Driver separate':''}</option>
 <optgroup label="Departments">${departments.map(d=>`<option value="department:${safe(d)}">${safe(d)}</option>`).join('')}</optgroup>
 <optgroup label="Employees">${staff.map(p=>`<option value="employee:${p.id}">${safe(p.name)} · ${safe(p.code)}</option>`).join('')}</optgroup>`
}
const types={
 Task:['taskkind','<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iClipboardCheck"/></svg>','Action required'],
 Announcement:['infokind','<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iMegaphone"/></svg>','Announcement'],
 Quiz:['quizkind','<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iListChecks"/></svg>','Quiz'],
 Choice:['replykind','<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iMessageSquare"/></svg>','Response requested']
}
const badge=n=>{const [kind,icon,title]=types[n.kind];return `<span class="badge ${kind}" style="background:var(--bg);color:var(--fg)">${icon} ${title}</span>`}
function noticePanel(groups){
 return `<div class="cover">${$('#art').innerHTML}<span class="icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iMegaphone"/></svg></span><div><h2>HR Notice Board</h2><p>${groups[0].length?groups[0].length+' notice'+(groups[0].length===1?' needs':'s need')+' your attention':'You’re all caught up'}</p></div></div>
 <nav class="tabs" aria-label="My notices">${['Pending','Upcoming','My responses'].map((name,i)=>`<button data-do="filter" data-id="${i}" aria-pressed="${tab===i}">${name} <b>${groups[i].length}</b></button>`).join('')}</nav>
 ${flash?`<div role="status" class="toast">${flash}</div>`:''}
 ${groups[tab].map(n=>{
 const [kind,icon,label]=types[n.kind]
 let line=tab===1?'Opens '+when(n.release):tab===2?when(n.done):n.due?(iso(n.due)<dateAt()?'Overdue · ':'Due ')+due(n):'Posted '+when(n.release)
 if(n.publishedResult)line='Winner and answers available';else if(n.running)line='Resume quiz · Timer running';else if(n.reflections?.length)line='Optional questions available';else if(!tab&&n.kind==="Quiz"&&n.tries?.length)line+=' · '+(n.limit-n.tries.length)+' left'
 return `<button class="notice-row ${kind}" data-do="read" data-id="${data.indexOf(n)}"><span class="icon">${icon}</span><span><small class="tag">${tab===2?safe(result(n)):label}</small><b>${safe(n.title)}</b><small>${line}</small></span>${tab===1?'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iLockKeyhole"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronRight"/></svg>'}</button>`
 }).join('')||`<p style="padding:24px" class="muted">${['No notices need your attention.','No upcoming notices.','Your completed tasks and replies will appear here.'][tab]}</p>`}
`
}
const duration=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
const elapsed=ms=>duration(Math.floor(ms/1000))+'.'+String(ms%1000).padStart(3,'0')
let quizInterval,saveChain=Promise.resolve(),quizScreen=null
function stopClock(){
 clearInterval(quizInterval)
 quizScreen=null
}
function showCurrent(id){
 const current=data.find(n=>n.id===id)
 if(!current){closePanel();render();return}
 list=[current];position=0;tab=current.done?2:0
 render();display()
}
async function reloadQuiz(id){
 if(await request())showCurrent(id)
}
function quizDisplay(n){
 stopClock()
 const version=n.tries.length
 if(n.running){takeQuiz(n);return}
 const last=latest(n)
 const score=last?`<div class="answer"><b>${last.auto?'Time’s up':'Submitted'} · ${safe(result(n))}</b><p>${when(last.at)} CAT</p></div>`:''
 if(n.done&&n.reflections){
  openPanel(`<form id="reflection"><div class="note">${badge(n)}<h2>${n.reflections.length===2?'Two optional questions':'Optional feedback'}</h2>${score}
   <p class="copy">Your score and finish time are saved. These answers are untimed and do not count towards the prize or your HR performance.</p>
   <p class="mini">HR admins can see your name and choices. You can skip any or all of these questions.</p>
   ${publicResult(n.publishedResult)}${n.reflections.map((q,i)=>pick(`${n.count+i+1}. ${q.title}`,q.options,i,false)).join('')}
   </div><div class="controls"><button type="button" class="btn" id="skip">Skip</button><button class="btn primary">Save responses</button></div></form>`)
  const send=async skip=>{
   const answers=new FormData($('#reflection'))
   const choices=n.reflections.map((q,i)=>skip||!answers.has('q'+i)?null:Number(answers.get('q'+i)))
   if(await request({action:'reflect',id:n.id,choices}))showCurrent(n.id)
  }
  $('#skip').onclick=()=>send(true)
  $('#reflection').onsubmit=e=>{e.preventDefault();send(false)}
  return
 }
 openPanel(`<div class="note">${badge(n)}<h2>${safe(n.title)}</h2><p class="copy">${safe(n.body)}</p>${score}
  ${publicResult(n.publishedResult)}${n.done?'':`<div class="deadline">${n.count} questions · ${duration(n.seconds)} · ${n.limit-version} attempt${n.limit-version===1?'':'s'} left</div>
  <p class="mini">The timer keeps running if you leave. Saved answers submit automatically when time runs out. Blank answers earn no points.</p>`}
  </div><div class="controls"><button class="btn" data-do="close">${n.done?'Close':'Later'}</button>
  ${n.done?'':'<button class="btn primary" id="begin">Start Quiz</button>'}</div>`)
 if(!n.done&&!version)recordOpen(n)
 if(!n.done)$('#begin').onclick=async()=>{
  if(busy)return
  $('#begin').disabled=true
  if(await request({action:'start',id:n.id,version}))showCurrent(n.id)
  else { $('#begin').disabled=false; await reloadQuiz(n.id) }
 }
}
function takeQuiz(n){
 const run=n.running, id=n.id, version=n.tries.length, picks=run.picks.slice()
 let index=picks.findIndex(v=>v===null), revision=run.revision, queue=0, locked=false,failed=false
 if(index<0)index=picks.length-1
 openPanel(`<div class="note testBody"><div class="between"><b id="counter"></b><strong class="badge" id="clock" role="timer"></strong></div>
  <progress id="quizProgress" max="${picks.length}"></progress><div id="currentQ"></div>
  <p class="mini" id="saved" role="status"></p></div><div class="controls"><button class="btn" id="backQ">Back</button><button class="btn primary" id="nextQ"></button></div>`)
 const screen=quizScreen=$('#currentQ'), current=()=>quizScreen===screen
 const remaining=()=>Math.max(0,Math.ceil((run.deadlineMs-Date.now()-clockOffset)/1000))
 const update=()=>{
  if(!current())return
  const total=picks.filter(v=>v!==null).length
  $('#quizProgress').value=total
  $('#saved').textContent=failed?'Could not confirm your answer. Reopen the quiz to check saved choices.':
   (queue?'Saving…':`${total} of ${picks.length} saved`)+(total<picks.length?' · Blank answers earn no points.':'')
  $('#nextQ').disabled=locked||failed
  $('#backQ').disabled=locked||index===0
 }
 const refresh=async()=>{
  await saveChain
  if(!current())return
  if(busy){setTimeout(refresh,250);return}
  if(await request())showCurrent(id)
  else if(current())setTimeout(refresh,3000)
 }
 const tick=()=>{
  if(!current())return
  const left=remaining()
  $('#clock').textContent=duration(left)
  $('#clock').classList.toggle('low',left<=20)
  if(!left&&!locked){
   locked=true;clearInterval(quizInterval);screen.inert=true;update()
   $('#saved').textContent='Time’s up. Checking your saved result…'
   void refresh()
  }
 }
 const draw=()=>{
  const q=n.questions[index]
  $('#counter').textContent=`Question ${index+1} of ${picks.length}`
  screen.innerHTML=pick(q.title,q.options,index)
  const inputs=screen.querySelectorAll('input')
  if(picks[index]!==null)inputs[picks[index]].checked=true
  $('#nextQ').textContent=index===picks.length-1?'Submit quiz':'Next'
  $('#layer').scrollTop=0
  update()
 }
 screen.onchange=e=>{
  if(locked||failed||!remaining())return tick()
  const question=index, choice=Number(e.target.value)
  picks[question]=choice;queue++;update()
  saveChain=saveChain.then(async()=>{
   if(failed)return
   const ok=await request({action:'answer',id,version,revision,question,choice})
   queue--
   if(!ok){failed=true;if(current())screen.inert=true}
   else revision++
   update()
  })
 }
 $('#backQ').onclick=()=>{if(index>0){index--;draw()}}
 $('#nextQ').onclick=async()=>{
  if(locked||failed)return
  if(index<picks.length-1){index++;draw();return}
  locked=true;screen.inert=true;update()
  await saveChain
  if(!current())return
  if(failed||!remaining()){await refresh();return}
  if(await request({action:'finish',id,version,revision}))showCurrent(id)
  else await refresh()
 }
 draw();quizInterval=setInterval(tick,200);tick()
}

function display(){
 const n=list[position],preview=mode==='preview',done=!preview&&n.done&&when(n.done)
 if(n.seconds&&!preview&&mode!=='employee'){quizDisplay(n);return}
 const tools=list.length>1?`<div class="pager"><button type="button" aria-label="Previous notice" data-do="prev"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronLeft"/></svg></button>${position+1} of ${list.length}<button type="button" aria-label="Next notice" data-do="next"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronRight"/></svg></button></div>`:''
 const controls=mode==='employee'?`<button type="button" data-do="later" class="btn">${n.timedInvite?"Later":"Remind me later"}</button><button type="button" class="btn primary" data-do="openhr">${popup?"Open in HR":"Open quiz"} <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iArrowRight"/></svg></button>`:preview?'<button type="button" data-do="close" class="btn">Back to HR</button>':done?'<button type="button" data-do="close" class="btn">Close</button>':`<button type="button" data-do="later" class="btn">Later</button><button class="btn primary" data-do="done"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iCheck"/></svg> ${{Choice:'Send response',Quiz:'Submit quiz',Announcement:'Acknowledge',Task:'Mark as done'}[n.kind]}</button>`
 let details=''
 if(done)details=`<div class="answer"><b>${n.kind==='Choice'?'You selected · ':''}${safe(result(n))}</b><p>${done}</p></div>`
 if(n.quizResult)details+=publicResult(n.quizResult,true)
 if(mode!=='employee'&&!done&&n.kind==='Choice')details=pick('Your choice',n.options,0)
 if(mode!=='employee'&&n.kind==='Quiz'){
  const attempts=preview?[]:(n.tries||[])
  if(preview&&n.seconds)details+=`<div class="deadline">${n.questions.length} questions · ${duration(n.seconds)} · ${n.limit} attempt${n.limit===1?'':'s'} left</div><p class="mini">Questions appear after the employee presses Start Quiz.</p>`
  else details+=`<div class="mini" style="margin-top:12px">Pass mark ${n.pass}% · ${attempts.length} of ${n.limit} attempts used</div>`
  details+=attempts.map((attempt,num)=>`<div class="answer"><b>Attempt ${num+1} · ${attempt.score}% · ${when(attempt.at)}</b>${attempt.picks.map((value,i)=>`<p>${safe(n.questions[i].title)}<br><b>You selected · ${safe(n.questions[i].options[value])}</b></p>`).join('')}</div>`).join('')
  if(!done&&!n.seconds)details+=n.questions.map((q,i)=>pick(q.title,q.options,i)).join('')
 }
 openPanel(`<form id="response"><div class="note"><div class="between">${badge(n)}${tools}</div><h2>${safe(n.title)}</h2><div class="meta"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iClock3"/></svg> ${when(n.release)} · Human Resources</div><p class="copy">${safe(n.body)}</p>${n.due&&!done?`<div class="deadline"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iCalendarClock"/></svg><div><small>Due by</small>${due(n)}</div></div>`:''}${details}</div><div class="controls">${controls}</div></form>`)

 if(popup)list.forEach(markShown)
 $('#response').onsubmit=async e=>{
  e.preventDefault()
  if(popup||preview||done||future(n)||busy)return
  const answers=new FormData(e.target)
  const picks=n.kind==='Quiz'?n.questions.map((q,i)=>Number(answers.get('q'+i))):n.kind==='Choice'?[Number(answers.get('q0'))]:[]
  if(!await request({action:'respond',id:n.id,version:n.tries.length,picks}))return
  const updated=data.find(item=>item.id===n.id)
  tab=updated?.done?2:0
  flash=tab===2?'Saved to My responses.':'Attempt saved.'
  render()
  if(n.kind==='Quiz'&&updated){list=[updated];position=0;display()}
  else closePanel()
 }
}
function pick(title,options,i,required=true){
 return `<fieldset class="question"><legend>${safe(title)}</legend>${options.map((opt,j)=>`<label class="choice"><input ${required?'required':''} type="radio" name="q${i}" value="${j}">${safe(opt)}</label>`).join('')}</fieldset>`
}
function read(i){
 const n=data[i]
 if(future(n)){
  mode='scheduled'
  openPanel(`<div class="note">${badge(n)}<h2>${safe(n.title)}</h2><p class="copy">The full notice will be available when HR publishes it.</p><div class="deadline"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iLockKeyhole"/></svg><div><small>Opens in Windhoek time</small>${when(n.release)}</div></div></div><div class="controls"><button class="btn" data-do="close">Back to dashboard</button></div>`)
  return
 }
 mode='inline';position=0;list=[n];display()
}
function compose(draft=null){
 mode='new'
 openPanel(`<form id="composer"><div class="note stack"><h2 style="margin:0">${draft?"Edit quiz draft":"New notice"}</h2>
 <div class="row"><label>Notice type<select name="kind"><option>Announcement</option><option>Task</option><option value="Choice">Multiple choice</option><option>Quiz</option></select></label><label>Send to<select name="who" required>${peopleOptions()}</select></label></div>
 <label>Title<input name="title" maxlength="95" required placeholder="What should staff know?"></label>
 <label>Message<textarea name="body" placeholder="Write your message here…" maxlength="1600" rows="3" required></textarea></label>
 <div id="quizbuilder" hidden></div>
 <label ${draft?"hidden":""}>Publish<select name="publish"><option>Now</option><option>Schedule for later</option></select></label>
 <label id="release" hidden>Publication date and time (CAT)<input type="datetime-local" name="release"></label>
 <label id="date" hidden>Due date and time (optional, CAT)<input type="datetime-local" name="due"></label>
 <p class="mini">Assign to active HR employees. Scheduled titles appear under Upcoming. Times are in Windhoek time (CAT).</p></div>
 <div class="controls"><button type="button" data-do="close" class="btn">Cancel</button><button class="btn" type="submit" id="saveDraft" hidden>Save draft</button><button class="btn primary" ${draft?"hidden":""}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iPlus"/></svg> Publish now</button></div></form>`)
 const f=$('#composer'),el=f.elements,builder=$('#quizbuilder')
 function addQuestion(q=null,extra=false){
 const item=document.createElement('div');item.className='questionEdit'
 item.innerHTML=`<label>Question<input class="prompt" maxlength="220" required></label><label>Answers, one per line<textarea class="options" required maxlength="500" rows="3" placeholder="First answer&#10;Second answer"></textarea></label><label>Correct answer<select class="correct" required></select></label><button type="button" class="textlink">Remove question</button>`
 const opts=item.querySelector('textarea'),correct=item.querySelector('select')
 if(extra){
  item.classList.add('optionalEdit')
  correct.parentElement.remove()
  item.querySelector('label').firstChild.textContent='Optional question'
 }
 opts.oninput=()=>{if(extra)return;const keep=correct.value;correct.innerHTML='<option value="">Choose an answer</option>'+opts.value.split('\n').map(s=>s.trim()).filter(Boolean).map((v,i)=>`<option value="${i}">${safe(v)}</option>`).join('');if(keep)correct.value=keep}
 if(q){
  item.querySelector('.prompt').value=q.title
  opts.value=q.options.join('\n');opts.oninput()
  if(!extra){correct.value=q.correct??'';item.dataset.note=q.note||''}
 }
 item.querySelector('button').onclick=()=>{
  if(extra||builder.querySelectorAll('.questionEdit:not(.optionalEdit)').length>1)item.remove()
 }
 const anchor=extra?$('#optionalAdd'):$('#addq')
 anchor.parentElement.insertBefore(item,anchor)
 }
 el.kind.onchange=()=>{
  const quiz=el.kind.value==='Quiz',choice=el.kind.value==='Choice'
  $('#date').hidden=!!draft||el.kind.value==='Announcement'
  $('#saveDraft').hidden=!quiz
  builder.hidden=!quiz&&!choice
  builder.innerHTML=quiz?`<div class="row"><label>Pass mark (%)<input type="number" value="80" min="1" max="100" name="pass" required></label><label>Attempts<input type="number" value="2" min="1" max="10" name="limit" required></label></div>
  <label>Time limit in minutes (optional)<input type="number" name="minutes" min="1" max="1440" placeholder="Off"></label>
  <p class="mini">Leave blank for an untimed quiz. Each employee’s timer begins at Start Quiz. Timed results are ranked by score, then elapsed time.</p><button type="button" class="btn" id="addq"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iPlus"/></svg> Add question</button><div id="extras" hidden><p class="mini">Optional questions appear after scoring and are untimed.</p><button type="button" id="optionalAdd" class="btn">Add optional question</button></div>`:choice?'<label>Choices, one per line<textarea required class="options" rows="3" maxlength="500"></textarea></label>':''
  if(quiz){
   $('#addq').onclick=()=>addQuestion()
   $('#optionalAdd').onclick=()=>addQuestion(null,true)
   el.minutes.oninput=()=>{
    $('#extras').hidden=!el.minutes.value
    $('#extras').querySelectorAll('input,textarea').forEach(e=>e.disabled=!el.minutes.value)
   }
   if(draft){
    el.pass.value=draft.pass;el.limit.value=draft.limit
    el.minutes.value=draft.seconds?draft.seconds/60:'';el.minutes.oninput()
    draft.questions.forEach(q=>addQuestion(q))
    draft.reflections?.forEach(q=>addQuestion(q,true))
   }else addQuestion()
  }
 }
 if(draft){
  el.title.value=draft.title;el.body.value=draft.body;el.who.value=draft.who
  el.kind.value='Quiz';el.kind.onchange();el.kind.disabled=true
 }
 el.publish.onchange=()=>{const later=el.publish.selectedIndex===1;$('#release').hidden=!later;el.release.required=later;f.querySelector(".primary").textContent=later?"Schedule notice":"Publish now"}
 f.oninput=e=>e.target.setCustomValidity('')
 f.onchange=e=>e.target.setCustomValidity('')
 f.onsubmit=async e=>{
  e.preventDefault()
  function invalid(field,msg){field.setCustomValidity(msg);field.reportValidity()}
  const fields=Object.fromEntries(new FormData(f)),kind=el.kind.value
  const saveOnly=!!draft||e.submitter?.id==='saveDraft'
  for(const field of f.querySelectorAll('[required]'))if(!field.disabled&&!field.value.trim())return invalid(field,'Enter a value.')
  const release=!saveOnly&&el.publish.selectedIndex===1?fields.release:'',deadline=saveOnly||kind==='Announcement'?'':fields.due
  if(release&&release<=dateAt())return invalid(el.release,'Choose a future time in Windhoek.')
  if(deadline&&deadline<=(release||dateAt()))return invalid(el.due,'The deadline must be after publication.')
  const n={action:'create',kind,title:fields.title.trim(),body:fields.body.trim(),who:fields.who,release,due:deadline}
  for(const field of builder.querySelectorAll('.options:not(:disabled)')){
   field.choices=field.value.split('\n').map(v=>v.trim()).filter(Boolean)
   if(field.choices.length<2||new Set(field.choices).size!==field.choices.length)return invalid(field,'Enter at least two different options, one per line, without duplicates.')
  }
  if(kind==='Choice')n.options=builder.querySelector('textarea').choices
  if(kind==='Quiz'){
   n.pass=+fields.pass;n.limit=+fields.limit;n.seconds=60*Number(fields.minutes||0)
   n.questions=[];n.reflections=[]
   for(const item of builder.querySelectorAll('.questionEdit')){
    const q={title:item.querySelector('.prompt').value.trim(),options:item.querySelector('textarea').choices}
    if(item.classList.contains('optionalEdit')){if(n.seconds)n.reflections.push(q);continue}
    q.correct=Number(item.querySelector('.correct').value)
    if(item.dataset.note)q.note=item.dataset.note
    n.questions.push(q)
   }
   if(saveOnly){
    n.action='draft'
    if(draft)Object.assign(n,{draftId:draft.draftId,revision:draft.revision,adminNote:draft.adminNote})
   }
  }
  if(await request(n)){
   closePanel();flash=saveOnly?'Quiz draft saved.':release?'Notice scheduled.':'Notice published.';render();host.scrollIntoView({block:'start'})
  }
 }
}
root.addEventListener('click',async e=>{
 const button=e.target.closest('[data-do]')
 if(!button||busy)return
 const action=button.dataset.do,i=Number(button.dataset.id)
 switch(action){
  case 'refresh':if(await request())render();break
  case 'filter':tab=i;render();break
  case 'read':{
   const id=data[i].id
   if(data[i].seconds){
    await saveChain
    if(!await request())break
    render()
    const fresh=data.findIndex(n=>n.id===id)
    if(fresh!==-1)read(fresh)
   }else read(i)
   break
  }
  case 'viewAnswers':{
   if(!admin)break
   const n=data.find(row=>row.id===i)
   const person=n?.people.find(r=>r.employeeId===Number(button.dataset.employee))
   if(person)reviewAnswers(n,person)
   break
  }
  case 'reviewWinner':{
   const n=data.find(row=>row.id===i)
   if(admin&&n?.review)reviewWinner(n)
   break
  }
  case 'new':compose();break
  case 'editDraft':compose(drafts[i]);break
  case 'scheduleDraft':scheduleDraft(drafts[i]);break
  case 'preview':mode='preview';list=[data[i]];position=0;display();break
  case 'publish':case 'withdraw':{
   mode=action
   const publish=action==='publish'
   openPanel(`<div class="note"><h2>${publish?'Publish now?':'Withdraw this notice?'}</h2>
   <p class="copy">“${safe(data[i].title)}” will ${publish?'be available immediately.':'leave the employee board. Existing responses will be retained.'}</p></div>
   <div class="controls"><button class="btn" data-do="close">Cancel</button>
   <button class="btn primary" data-do="confirm" data-id="${i}">${publish?'Publish now':'Withdraw'}</button></div>`)
   break
  }
  case 'confirm':
   if(await request({action:mode,id:data[i].id})){flash=mode==='publish'?'Notice published.':'Notice withdrawn.';closePanel();render()}
   break
  case 'driverOpen':{
   const index=data.findIndex(n=>n.id===Number(button.dataset.notice))
   if(index>=0)read(index)
   break
  }
  case 'openhr':location.assign(url((popup?'portal-login.php':'notice-board.php')+'?notice='+list[position].id));break
  case 'later':case 'close':closePanel();break
  case 'prev':case 'next':position=(position+(action==='next'?1:-1)+list.length)%list.length;display();break
 }
})
$('#layer').addEventListener('cancel',e=>{e.preventDefault();if(!busy)closePanel()})

function watchInvitations(){
  document.addEventListener('visibilitychange',checkPopup)
  window.addEventListener('focus',checkPopup)
  window.addEventListener('pageshow',e=>{if(e.persisted)void checkPopup()})
  setInterval(checkPopup,20000)
  void checkPopup()
}
// Do not preview a private announcement on the driver's home screen.
async function driverNotices(){
 if(document.hidden||busy||mode)return
 const previous=data
 if(!await request()){
  host.hidden=true
  return
 }
 if(mode)return
 if(JSON.stringify(previous)!==JSON.stringify(data)||host.hidden)render()
 const n=data.find(item=>!future(item)&&!item.done&&!item.running&&!wasShown(item))
 if(!n||popupBlocked())return
 mode='driverInvite'
 openPanel(`<div class="note">${badge(n)}<h2>You have a new HR notice</h2>
 <p class="mini">${when(n.release)} · Human Resources</p></div>
 <div class="controls"><button type="button" class="btn" data-do="later">Later</button>
 <button type="button" class="btn primary" data-do="driverOpen" data-notice="${n.id}">Open notice</button></div>`)
 markShown(n)
}
async function start(){
 if(driver){
  document.addEventListener('visibilitychange',driverNotices)
  window.addEventListener('pageshow',e=>{if(e.persisted)void driverNotices()})
  setInterval(driverNotices,20000)
  await driverNotices()
  return
 }
 if(popup){
  watchInvitations()
 }else{
  if(!await request())return
  if(admin){
   setInterval(updateTimers,500)
   setInterval(liveProgress,5000)
   document.addEventListener('visibilitychange',liveProgress)
  }
  render()
  const selected=Number(new URL(location.href).searchParams.get('notice'))
  if(admin){
   const index=data.findIndex(n=>n.id===selected||n.previousId===selected)
   if(index!==-1)root.querySelectorAll('article.card')[drafts.length+index]?.scrollIntoView({block:'center'})
  }else{
   const index=data.findIndex(n=>n.id===selected||n.previousId===selected)
   if(index!==-1)read(index)
   if(selfService)watchInvitations()
  }
 }
}
start()
})()

/* ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */
