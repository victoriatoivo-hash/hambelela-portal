(() => {
'use strict'
const script=document.currentScript
const popup=script.dataset.popup==='1'
const base=new URL('../',script.src)
const url=path=>new URL(path,base).href
const host=popup?document.createElement('div'):document.getElementById('hr-notice-board')
if(!host || host.shadowRoot)return
if(popup)document.body.append(host)
// Isolate the HR typography and controls from both application shells.
const root=host.attachShadow({mode:'open'})
root.innerHTML=`<link rel="stylesheet" href="${new URL('notice-board.css',script.src).href}?v=1">
<svg style="position:absolute;width:0;height:0" aria-hidden="true"><symbol id="iMegaphone" viewBox="0 0 24 24"><path d="M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><path d="M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14"/><path d="M8 6v8"/></symbol><symbol id="iX" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></symbol><symbol id="iPlus" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></symbol><symbol id="iUsers" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/></symbol><symbol id="iChevronDown" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol><symbol id="iEye" viewBox="0 0 24 24"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></symbol><symbol id="iClipboardCheck" viewBox="0 0 24 24"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/></symbol><symbol id="iListChecks" viewBox="0 0 24 24"><path d="M13 5h8"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/></symbol><symbol id="iMessageSquare" viewBox="0 0 24 24"><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/></symbol><symbol id="iLockKeyhole" viewBox="0 0 24 24"><circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/></symbol><symbol id="iChevronRight" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol><symbol id="iChevronLeft" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol><symbol id="iArrowRight" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></symbol><symbol id="iCheck" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol><symbol id="iClock3" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6h4"/></symbol><symbol id="iCalendarClock" viewBox="0 0 24 24"><path d="M16 2v3"/><path d="M17 15.5v1.7l1 .625"/><path d="M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935"/><path d="M3 9h9.873"/><path d="M8 2v3"/><circle cx="17" cy="17" r="5"/></symbol></svg><div id="boardContent"></div><dialog id="layer" aria-labelledby="dialogTitle"><div id="panel" class="panel"></div></dialog>
<template id="art">
<svg viewBox="0 0 184 100" class="leaves" aria-hidden="true">
<g fill="#4e9166" opacity=".55">
<path d="M101 112Q90 56 21 55Q40 109 101 112"/><path d="M134 78Q81 54 90 -12Q141 14 134 78"/><path d="M128 87Q145 39 198 45Q190 84 128 87"/><path d="M140 36Q139 -12 190 -29Q187 19 140 36"/>
</g><g stroke="#abce9e" fill="none" stroke-width="1.15" opacity=".44"><path d="M98 115Q133 87 141 33L163 6M131 77Q112 56 99 10M129 86Q155 64 180 56M99 110Q78 84 37 64"/><path d="M113 46L114 25M122 63L101 50M147 73L163 74M164 63L167 54M72 85L65 71M78 90L55 88"/></g></svg>
</template>
`
const $=s=>root.querySelector(s),safe=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
let data=[],staff=[],admin=false,token='',tab=0,position=0,mode='',list=[],flash='',busy=false,offset=0,refreshTimer
const dateAt=()=>new Date(Date.now()+offset).toISOString().slice(0,16)
const iso=s=>s.replace(' ','T').slice(0,16)
const when=s=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(iso(s)+'Z'))+' · '+s.slice(11,16)
const due=n=>when(n.due),future=n=>n.scheduled
const latest=n=>n.tries?.[n.tries.length-1]
function result(n,r=n){
 const attempt=latest(r)
 if(!attempt)return 'Pending'
 if(n.kind==='Quiz')return (attempt.score>=n.pass?'Passed':r.done?'Not passed':'Try again')+' · '+attempt.score+'%'
 if(n.kind==='Choice')return n.options[attempt.picks[0]]
 return n.kind==='Task'?'Completed':'Acknowledged'
}
function groupsForMe(){
 return [data.filter(n=>!future(n)&&!n.done),data.filter(future).reverse(),
  data.filter(n=>n.done).sort((a,b)=>b.done.localeCompare(a.done))]
}
function render(){
 if(popup)return
 $('#boardContent').innerHTML=admin?board():`<div class="employee"><section class="card">${noticePanel(groupsForMe())}</section>
 <p class="mini" style="margin-top:12px">Times shown in Windhoek time (CAT).</p></div>`
 flash=''
}
function openPanel(content){
 $('#panel').innerHTML=`<div class="cover">${$('#art').innerHTML}<span class="icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iMegaphone"/></svg></span><div><small>Hambelela Organic</small><h1 id="dialogTitle">HR Notice Board</h1></div><button data-do="close" aria-label="Close" class="close"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iX"/></svg></button></div>${content}<div hidden role="alert" id="problem"></div>`
 if(!$('#layer').open)$('#layer').showModal()
 $('#layer').scrollTop=0
 $('.close').focus({preventScroll:true})
}
function closePanel(){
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
  const endpoint=popup?'portal-login.php?hr_board=peek':'notice-board.php?api=1'
  const response=await fetch(url(endpoint),{
   credentials:'same-origin',cache:'no-store',redirect:'error',
   ...(payload?{method:'POST',headers:{'Content-Type':'application/json','X-HR-Notice-Token':token},body:JSON.stringify(payload)}:{})
  })
  const result=await response.json()
  if(!response.ok){errorMessage(result.error||'Refresh the HR Portal and try again.');return false}
  if(!Array.isArray(result.items))throw new Error()
  data=result.items;admin=result.admin;staff=result.staff||[];token=result.token
  offset=Date.parse(result.now.replace(' ','T')+'Z')-Date.now()
  clearTimeout(refreshTimer)
  const first=data.filter(future).map(n=>Date.parse(n.release.replace(' ','T')+'Z')-Date.now()-offset)
  if(!popup&&first.length)refreshTimer=setTimeout(checkSchedule,Math.min(2147480000,Math.max(500,Math.min(...first)+1000)))
  return true
 }catch(e){errorMessage('Could not confirm the latest notices. Refresh the page before retrying.');return false}
 finally{busy=false}
}
async function checkSchedule(){
 if(busy||mode&&mode!=='scheduled'){refreshTimer=setTimeout(checkSchedule,5000);return}
 if(await request()){if(mode==='scheduled')closePanel();render()}
}
function board(){
 return `<section class="hr"><div class="between"><h1>Staff notices</h1><button class="btn primary" data-do="new"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iPlus"/></svg> New notice</button></div>
 <p class="muted intro">Schedule announcements, tasks and quizzes in Windhoek time (CAT).</p>
 <div class="stack">${flash?`<div role="status" class="toast">${flash}</div>`:''}${data.map((n,i)=>{
 const count=n.people.filter(r=>r.done).length
 return `<article class="card"><div class="between">${badge(n)} <small>${future(n)?'Scheduled · ':''}${when(n.release)}</small></div>
 <h2>${safe(n.title)}</h2><div class="meta"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iUsers"/></svg> ${safe(n.audience)} · ${n.people.length} assigned${n.due?' · Due '+due(n):''}</div>
 <p class="copy">${safe(n.body)}</p><details><summary><span class="progress"><span style="width:${count/n.people.length*100}%"></span></span>${count} of ${n.people.length} ${n.kind==='Task'?'completed':n.kind==='Announcement'?'acknowledged':'responded'} <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronDown"/></svg></summary>
 ${n.people.map(r=>`<div class="person between"><b>${safe(r.name)}</b><span class="${r.done?'badge':'muted'}">${future(n)?'Scheduled':safe(result(n,r))} ${latest(r)?' · '+when(latest(r).at):''}</span></div>`).join('')}</details>
 <div class="between" style="margin-top:14px"><button data-do="preview" data-id="${i}" class="textlink"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iEye"/></svg> Preview notice</button><button class="textlink" data-do="withdraw" data-id="${i}">Withdraw</button></div>
 ${future(n)?`<button class="btn" data-do="publish" data-id="${i}">Publish now</button>`:''}</article>`
 }).join('')||'<div class="card">No active notices. Select New notice to create one.</div>'}</div></section>`
}
function peopleOptions(){
 const departments=[...new Set(staff.map(p=>p.department).filter(Boolean))].sort()
 return `<option value="">Choose recipients</option><option value="all">All staff (${staff.length})</option>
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
 if(!tab&&n.kind==="Quiz"&&n.tries?.length)line+=' · '+(n.limit-n.tries.length)+' left'
 return `<button class="notice-row ${kind}" data-do="read" data-id="${data.indexOf(n)}"><span class="icon">${icon}</span><span><small class="tag">${tab===2?safe(result(n)):label}</small><b>${safe(n.title)}</b><small>${line}</small></span>${tab===1?'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iLockKeyhole"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronRight"/></svg>'}</button>`
 }).join('')||`<p style="padding:24px" class="muted">${['No notices need your attention.','No upcoming notices.','Your completed tasks and replies will appear here.'][tab]}</p>`}
`
}
function display(){
 const n=list[position],preview=mode==='preview',done=!preview&&n.done&&when(n.done)
 const tools=list.length>1?`<div class="pager"><button type="button" aria-label="Previous notice" data-do="prev"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronLeft"/></svg></button>${position+1} of ${list.length}<button type="button" aria-label="Next notice" data-do="next"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iChevronRight"/></svg></button></div>`:''
 const controls=mode==='employee'?'<button type="button" data-do="later" class="btn">Remind me later</button><button type="button" class="btn primary" data-do="openhr">Open in HR <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iArrowRight"/></svg></button>':preview?'<button type="button" data-do="close" class="btn">Back to HR</button>':done?'<button type="button" data-do="close" class="btn">Close</button>':`<button type="button" data-do="later" class="btn">Later</button><button class="btn primary" data-do="done"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iCheck"/></svg> ${{Choice:'Send response',Quiz:'Submit quiz',Announcement:'Acknowledge',Task:'Mark as done'}[n.kind]}</button>`
 let details=''
 if(done)details=`<div class="answer"><b>${n.kind==='Choice'?'You selected · ':''}${safe(result(n))}</b><p>${done}</p></div>`
 if(mode!=='employee'&&!done&&n.kind==='Choice')details=pick('Your choice',n.options,0)
 if(mode!=='employee'&&n.kind==='Quiz'){
  const attempts=preview?[]:(n.tries||[])
  details+=`<div class="mini" style="margin-top:12px">Pass mark ${n.pass}% · ${attempts.length} of ${n.limit} attempts used</div>`
  details+=attempts.map((attempt,num)=>`<div class="answer"><b>Attempt ${num+1} · ${attempt.score}% · ${when(attempt.at)}</b>${attempt.picks.map((value,i)=>`<p>${safe(n.questions[i].title)}<br><b>You selected · ${safe(n.questions[i].options[value])}</b></p>`).join('')}</div>`).join('')
  if(!done)details+=n.questions.map((q,i)=>pick(q.title,q.options,i)).join('')
 }
 openPanel(`<form id="response"><div class="note"><div class="between">${badge(n)}${tools}</div><h2>${safe(n.title)}</h2><div class="meta"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iClock3"/></svg> ${when(n.release)} · Human Resources</div><p class="copy">${safe(n.body)}</p>${n.due&&!done?`<div class="deadline"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iCalendarClock"/></svg><div><small>Due by</small>${due(n)}</div></div>`:''}${details}</div><div class="controls">${controls}</div></form>`)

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
function pick(title,options,i){
 return `<fieldset class="question"><legend>${safe(title)}</legend>${options.map((opt,j)=>`<label class="choice"><input required type="radio" name="q${i}" value="${j}">${safe(opt)}</label>`).join('')}</fieldset>`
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
function compose(){
 mode='new'
 openPanel(`<form id="composer"><div class="note stack"><h2 style="margin:0">New notice</h2>
 <div class="row"><label>Notice type<select name="kind"><option>Announcement</option><option>Task</option><option value="Choice">Multiple choice</option><option>Quiz</option></select></label><label>Send to<select name="who" required>${peopleOptions()}</select></label></div>
 <label>Title<input name="title" maxlength="95" required placeholder="What should staff know?"></label>
 <label>Message<textarea name="body" placeholder="Write your message here…" maxlength="1600" rows="3" required></textarea></label>
 <div id="quizbuilder" hidden></div>
 <label>Publish<select name="publish"><option>Now</option><option>Schedule for later</option></select></label>
 <label id="release" hidden>Publication date and time (CAT)<input type="datetime-local" name="release"></label>
 <label id="date" hidden>Due date and time (optional, CAT)<input type="datetime-local" name="due"></label>
 <p class="mini">Assign to active HR employees. Scheduled titles appear under Upcoming. Times are in Windhoek time (CAT).</p></div>
 <div class="controls"><button type="button" data-do="close" class="btn">Cancel</button><button class="btn primary"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iPlus"/></svg> Publish now</button></div></form>`)
 const f=$('#composer'),el=f.elements,builder=$('#quizbuilder')
 function addQuestion(){
 const item=document.createElement('div');item.className='questionEdit'
 item.innerHTML=`<label>Question<input class="prompt" maxlength="220" required></label><label>Answers, one per line<textarea class="options" required maxlength="500" rows="3" placeholder="First answer&#10;Second answer"></textarea></label><label>Correct answer<select class="correct" required></select></label><button type="button" class="textlink">Remove question</button>`
 const opts=item.querySelector('textarea'),correct=item.querySelector('select')
 opts.oninput=()=>{const keep=correct.value;correct.innerHTML=opts.value.split('\n').map(s=>s.trim()).filter(Boolean).map((v,i)=>`<option value="${i}">${safe(v)}</option>`).join('');if(keep)correct.value=keep}
 item.querySelector('button').onclick=()=>{if(builder.querySelectorAll('.questionEdit').length>1)item.remove();builder.querySelector('.questionEdit button').hidden=builder.querySelectorAll('.questionEdit').length===1}
 builder.insertBefore(item,$('#addq'));builder.querySelector('.questionEdit button').hidden=builder.querySelectorAll('.questionEdit').length===1
 }
 el.kind.onchange=()=>{
  const quiz=el.kind.value==='Quiz',choice=el.kind.value==='Choice'
  $('#date').hidden=el.kind.value==='Announcement'
  builder.hidden=!quiz&&!choice
  builder.innerHTML=quiz?`<div class="row"><label>Pass mark (%)<input type="number" value="80" min="1" max="100" name="pass" required></label><label>Attempts<input type="number" value="2" min="1" max="10" name="limit" required></label></div><button type="button" class="btn" id="addq"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#iPlus"/></svg> Add question</button>`:choice?'<label>Choices, one per line<textarea required class="options" rows="3" maxlength="500"></textarea></label>':''
  if(quiz){$('#addq').onclick=addQuestion;addQuestion()}
 }
 el.publish.onchange=()=>{const later=el.publish.selectedIndex===1;$('#release').hidden=!later;el.release.required=later;f.querySelector(".primary").textContent=later?"Schedule notice":"Publish now"}
 f.oninput=e=>e.target.setCustomValidity('')
 f.onchange=e=>e.target.setCustomValidity('')
 f.onsubmit=async e=>{
  e.preventDefault()
  function invalid(field,msg){field.setCustomValidity(msg);field.reportValidity()}
  const fields=Object.fromEntries(new FormData(f)),kind=fields.kind
  for(const field of f.querySelectorAll('[required]'))if(!field.value.trim())return invalid(field,'Enter a value.')
  const release=el.publish.selectedIndex===1?fields.release:'',deadline=kind==='Announcement'?'':fields.due
  if(release&&release<=dateAt())return invalid(el.release,'Choose a future time in Windhoek.')
  if(deadline&&deadline<=(release||dateAt()))return invalid(el.due,'The deadline must be after publication.')
  const n={action:'create',kind,title:fields.title.trim(),body:fields.body.trim(),who:fields.who,release,due:deadline}
  for(const field of builder.querySelectorAll('.options')){
   field.choices=field.value.split('\n').map(v=>v.trim()).filter(Boolean)
   if(field.choices.length<2||new Set(field.choices).size!==field.choices.length)return invalid(field,'Enter at least two different options, one per line, without duplicates.')
  }
  if(kind==='Choice')n.options=builder.querySelector('textarea').choices
  if(kind==='Quiz'){
   n.pass=+fields.pass;n.limit=+fields.limit
   n.questions=[...builder.querySelectorAll('.questionEdit')].map(item=>({title:item.querySelector('.prompt').value.trim(),options:item.querySelector('textarea').choices,correct:+item.querySelector('select').value}))
  }

  if(await request(n)){
   closePanel();flash=release?'Notice scheduled.':'Notice published.';render();host.scrollIntoView({block:'start'})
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
  case 'read':read(i);break
  case 'new':compose();break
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
  case 'openhr':location.assign(url('portal-login.php?notice='+list[position].id));break
  case 'later':case 'close':closePanel();break
  case 'prev':case 'next':position=(position+(action==='next'?1:-1)+list.length)%list.length;display();break
 }
})
$('#layer').addEventListener('cancel',e=>{e.preventDefault();if(!busy)closePanel()})

async function start(){
 const key='hr-notice:'+script.dataset.session
 if(popup){
  try{if(sessionStorage.getItem(key))return}catch{}
 }
 if(!await request())return
 if(popup){
  if(!data.length)return
  // Let existing required prompts finish before the HR dialog takes focus.
  const offer=()=>{
   if(document.hidden||document.querySelector('dialog[open], [aria-modal=true]:not([hidden])')?.getClientRects().length){
    setTimeout(offer,1500);return
   }
   list=data;mode='employee';display()
   try{sessionStorage.setItem(key,'1')}catch{}
  }
  offer()
 }else{
  render()
  if(!admin){
   const selected=Number(new URL(location.href).searchParams.get('notice'))
   const index=data.findIndex(n=>n.id===selected)
   if(index!==-1)read(index)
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
