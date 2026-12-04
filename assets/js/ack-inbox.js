(()=>{
 const root=document.querySelector('#ack-private'),error=document.querySelector('#ack-contact-error');
 const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
 let seq=0;
 async function request(url,options){
  const r=await fetch(url,{cache:'no-store',...options});
  if(r.redirected || r.status===401)throw Error('Please sign in again, then reopen the private inbox.');
  const d=await r.json().catch(()=>null);
  if(!d || typeof d!=='object')throw Error('The portal did not confirm this request. Please try again.');
  if(!r.ok)throw Error(d.error||'The private inbox is unavailable. Please try again.');
  return d;
 }
 let selected=null,history,composer,snapshot='';
 function renderHistory(data){
  const fragment=document.createDocumentFragment();
  const add=(tag,text)=>fragment.appendChild(el(tag,text));
  if(data.owner){
   add('h3','Employee conversations');
   if(!data.threads.length)add('p','No private questions yet.');
   for(const thread of data.threads){
    const button=add('button',thread.full_name);
    button.type='button';button.onclick=()=>load(thread.employee_id);
   }
  }
  if(data.employee){
   const employee=data.threads?.find(t=>Number(t.employee_id)===Number(data.employee));
   add('h3',data.owner?'Conversation with '+(employee?.full_name??'employee'):'Your conversation');
   const topics=new Map();
   for(const message of data.messages){
    if(Number(message.starts_topic)===1)add('p','New conversation · '+message.created_at).className='ack-topic-divider';
    const row=add('p'),own=Number(message.sender_id)===Number(data.employee);
    row.className='ack-thread-message';row.dataset.sender=own?'employee':'owner';
    row.append(el('strong',(own?'Employee':'Owner')+' · '+message.created_at),el('br'),document.createTextNode(message.body));
    const topic=Number(message.topic_id);
    if(topic&&!topics.has(topic))topics.set(topic,message.body);
   }
   for(const [topic,title] of topics){
    const button=add('button','View conversation: '+title.slice(0,80));
    button.type='button';button.onclick=()=>window.AckReportThread?.assistance(topic,data.csrf);
   }
  }
  history.replaceChildren(fragment);
 }
 function createComposer(data){
  const form=el('form'),label=el('label','Start a new conversation'),input=el('textarea'),button=el('button','Send');
  let key='',previous=null;
  input.required=true;input.maxLength=6000;label.append(input);form.append(label,button);
  form.onsubmit=async event=>{
   event.preventDefault();
   if(button.disabled)return;
   button.disabled=true;input.readOnly=true;error.textContent='';
   if(input.value!==previous){key=crypto.randomUUID();previous=input.value;}
   try{
    const result=await request('api.php?action=message',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':data.csrf},
     body:JSON.stringify({employee:data.employee,new_topic:true,message:input.value,request_key:key})});
    if(result.ok!==true)throw Error('Sending was not confirmed. Please try again.');
    input.value='';previous=null;
    window.dispatchEvent(new Event('ack:attention-changed'));
    await load(selected,true);
   }catch(e){error.textContent=e.message;}
   finally{button.disabled=false;input.readOnly=false;}
  };
  return form;
 }
 async function load(id=0,background=false){
  selected=Number(id);
  const run=++seq;
  if(!background)error.textContent='';
  try{
   const data=await request('api.php?action=inbox&id='+selected);
   if(run!==seq)return;
   if(!history){history=el('div');root.append(history);}
   const next=JSON.stringify([data.owner,data.employee,data.threads,data.messages,data.csrf]);
   if(snapshot!==next){renderHistory(data);snapshot=next;}
   if(!data.owner&&data.employee){
    if(!composer||composer.dataset.employee!==String(data.employee)||composer.dataset.csrf!==data.csrf){
     composer?.remove();composer=createComposer(data);
     composer.dataset.employee=data.employee;composer.dataset.csrf=data.csrf;root.append(composer);
    }
   }else if(composer){composer.remove();composer=null;}
  }catch(e){if(run===seq&&!background)error.textContent=e.message||'Could not load messages.';}
 }
 const refreshInbox=()=>{if(selected!==null&&!document.hidden)load(selected,true);};
 window.addEventListener('ack:messages-changed',refreshInbox);
 document.addEventListener('visibilitychange',refreshInbox);
 // Reconcile an open inbox after a missed revision or a temporary read failure.
 setInterval(refreshInbox,15000);
 document.querySelector('#ack-private-open').onclick=()=>load();
 const panel=document.querySelector('#anonymous[data-csrf]');
 if(panel){
  const field=id=>panel.querySelector('#unnamed-'+id);
  const post=data=>request('api.php?action=unnamed_report',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':panel.dataset.csrf},body:JSON.stringify(data)});
  let key='',sent=false;
  const send=field('send'),check=field('check'),body=field('body'),receipt=field('receipt');
  send.disabled=!window.crypto?.getRandomValues;check.disabled=false;
  send.onclick=async()=>{
   if(sent||!body.value.trim()){if(!sent){field('result').textContent='Write your report first.';body.focus();}return;}
   if(!key)key=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase().match(/.{4}/g).join('-');
   field('code').value=key;receipt.hidden=false;field('done').hidden=true;
   send.disabled=true;body.readOnly=true;field('result').textContent='Sending…';
   try{const r=await post({action:'submit',code:key,body:body.value});if(r.saved!==true)throw Error('Sending was not confirmed.');
    sent=true;lookupThread.watch(key);body.value='';field('result').textContent='Sent without your name. Save your private reply code now.';
   }catch(e){field('result').textContent=e.message+' Keep the code and retry if needed.';}
   finally{send.disabled=sent;body.readOnly=sent;field('done').hidden=!sent;}
  };
  field('done').onclick=()=>{key='';sent=false;receipt.hidden=true;field('code').value='';field('result').textContent='';send.disabled=false;body.readOnly=false;};
  const lookupThread=window.anonymousConversation(post,field('answer'));field('lookup').oninput=()=>{lookupThread.forget();field('answer').textContent='';};check.onclick=()=>lookupThread.open(field('lookup').value);
 }
 const route=()=>{if(location.hash==='#private'&&!root.childElementCount){const thread=new URLSearchParams(location.search).get('thread');load(/^\d+$/.test(thread||'')?Number(thread):0);}};
 window.addEventListener('hashchange',route);route();
})();
