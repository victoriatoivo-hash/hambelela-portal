(()=>{
 'use strict';
 const base=(document.currentScript.dataset.base||'')+'/apps/acknowledgments/';
 const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
 const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
 async function post(id,csrf,action,message='',key=crypto.randomUUID()){
  const r=await fetch(base+'api.php?action=respond',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({recipient_id:id,request_key:key,action,message})});
  if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Please sign in again.');
  const d=await r.json();if(!r.ok)throw Error(d.error||'Not saved. Please retry.');
 }
 function view(id,csrf,recipient,fromNotice=false){
  const modal=el('dialog');modal.className='ack-image-dialog';modal.setAttribute('aria-label','Acknowledgment image');
  if(fromNotice)modal.classList.add('ack-notice-viewer');
  const h=el('header'),close=btn('×',()=>modal.close());close.setAttribute('aria-label','Close image');h.append(el('strong','Acknowledgment image'),close);
  const img=el('img'),status=el('p','Loading image…'),actions=el('div');img.alt='Image attached to this acknowledgment';status.setAttribute('role','status');
  modal.append(h,img,status,actions);document.body.append(modal);modal.showModal();close.focus();
  modal.onclose=()=>modal.remove();modal.onclick=e=>{if(e.target===modal&&!(e.clientX>=modal.getBoundingClientRect().left&&e.clientX<=modal.getBoundingClientRect().right&&e.clientY>=modal.getBoundingClientRect().top&&e.clientY<=modal.getBoundingClientRect().bottom))modal.close();};
  const key=crypto.randomUUID();
  async function opened(){
   if(!modal.open)return;actions.replaceChildren();
   if(!recipient){status.textContent='Owner preview';return;}
   try{await post(id,csrf,'image_opened','',key);if(!modal.open)return;status.textContent='Image opened. Do you understand it? This does not sign the acknowledgment.';
    for(const [name,action] of [['I understand','image_understood'],['I don’t understand','image_unclear']]){
     actions.append(btn(name,async()=>{actions.querySelectorAll('button').forEach(b=>b.disabled=true);try{await post(id,csrf,action);status.textContent='Your response was saved.';actions.replaceChildren();}catch(e){status.textContent=e.message;actions.querySelectorAll('button').forEach(b=>b.disabled=false);}}));}}
   catch(e){status.textContent=e.message;actions.append(btn('Retry recording view',opened));}
  }
  img.onload=opened;img.onerror=()=>{status.textContent='Image could not be opened. No view was recorded.';};img.src=base+'image.php?id='+Number(id);
 }
 function setup(form,old){
  const block=el('section');block.className='ack-form-section ack-material';
  block.innerHTML='<h2>Image and question</h2><label>Attach an image (optional, JPG or PNG up to 2 MB)<input type="file" name="material_image" accept="image/png,image/jpeg"></label><label>Question for each employee (optional)<textarea name="material_question" maxlength="1200"></textarea></label>';
  if(old?.image_type){const label=el('label','Remove existing image '),c=el('input');c.type='checkbox';c.name='remove_image';label.append(c);block.append(label);}
  form.querySelector('footer').before(block);form.elements.material_question.value=old?.question||'';
  if(!old){const preset=btn('Use Berry Good Times RSVP',()=>{
   form.elements.material_question.value='Berry Good Times | RSVP v1';
   const title=form.elements.title;if(title&&!title.value)title.value='Berry Good Times | Year-end outing';
   const req=form.elements.required;if(req)req.checked=false;
   const editor=form.querySelector('#ack-editor');if(editor&&!editor.textContent.trim())editor.textContent='Our year-end outing is at EdenBerry Farm on Saturday, 5 December. Meet at the office by 9:00 am so we can leave together. The outing ends at 1:00 pm. Wear comfy shoes and bring sunscreen and a water bottle. Please select your RSVP choices.';
   const when=form.elements.scheduled_at,later=form.querySelector('[name=send_mode][value=later]');
   if(when&&later){later.checked=true;when.value='2026-12-02T08:30';later.dispatchEvent(new Event('change',{bubbles:true}));}
   const banner=form.elements.material_image;
   if(banner){banner.required=true;banner.setAttribute('aria-describedby','berry-banner-help');}
   let help=block.querySelector('#berry-banner-help');
   if(!help){help=el('p','Attach the approved private banner, select only the four intended employees, and save the schedule. No poll is sent automatically.');help.id='berry-banner-help';help.className='ack-help';block.append(help);}
  });preset.className='ack-action secondary';block.append(preset);}

 }
 async function fields(form){
  const out={question:form.elements.material_question.value,remove_image:!!form.elements.remove_image?.checked},file=form.elements.material_image.files[0];
  if(file){if(file.size>2097152)throw Error('Choose an image up to 2 MB.');out.image=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('Could not read image.'));r.readAsDataURL(file);});}return out;
 }
 const berryPoll='Berry Good Times | RSVP v1';
 function berryForm(d,csrf,done,later){
  const card=el('section');card.className='ack-berry-card';
  const head=el('header');
  if(d.image_type){const art=el('img');art.alt='EdenBerry logo over a strawberry field';art.src=base+'image.php?id='+Number(d.id);head.append(art);}
  head.append(el('h2','Berry Good Times 🍓'),el('p','EdenBerry Farm · Saturday, 5 December'));
  const info=el('p','Meet at the office by 9:00 am so we can leave together. The outing ends at 1:00 pm.');
  info.className='ack-berry-info';
  const form=el('form'),footer=el('footer'),status=el('p'),submit=el('button','Send my RSVP 🍓');
  status.setAttribute('role','status');submit.type='submit';
  function options(name,title,values,required){
   const group=el('fieldset');group.append(el('legend',title));
   for(const value of values){const label=el('label'),radio=el('input');radio.type='radio';radio.name=name;radio.value=value;radio.required=required;label.append(radio,document.createTextNode(value));group.append(label);}
   form.append(group);return group;
  }
  function extra(group,name,prompt){
   const label=el('label',prompt),input=el('textarea');input.name=name;input.maxLength=500;input.rows=2;label.className='ack-berry-extra';label.hidden=true;input.disabled=true;
   label.append(input);group.append(label);return {label,input};
  }
  options('attendance','Are you coming?',['Count me in!','Not sure yet','I can’t make it'],true);
  const drinks=options('drink','What would you like to drink?',['Water','Juice','Soft drink','Something else'],false);
  const drink=extra(drinks,'drink_detail','What would you like?');
  const diet=options('diet','Any food allergies or dietary requirements?',['None','Yes','I’ll tell Victoria privately'],false);
  const dietText=extra(diet,'diet_detail','Anything Victoria should plan around? (Optional)');
  options('fun','What are you most looking forward to?',['Strawberry picking','Team games','The food','A relaxed day out'],false);
  function show(field,visible,required=false){field.label.hidden=!visible;field.input.disabled=!visible;field.input.required=visible&&required;}
  form.addEventListener('change',()=>{const v=form.elements.drink.value;show(drink,['Juice','Soft drink','Something else'].includes(v),v==='Something else');show(dietText,form.elements.diet.value==='Yes');});
  footer.append(submit);
  if(later)footer.append(btn('Remind me later',later));
  form.append(el('p','Wear comfy shoes and bring sunscreen and a water bottle.'),footer,status);card.append(head,info,form);
  let key=crypto.randomUUID(),previous='',busy=false;
  form.addEventListener('submit',async event=>{
   event.preventDefault();event.stopPropagation();if(busy||!form.reportValidity())return;
   const payload={};for(const [field,value] of new FormData(form))payload[field]=value.trim();
   const body=JSON.stringify(payload);if(body!==previous){key=crypto.randomUUID();previous=body;}
   busy=true;form.dataset.saving='1';submit.disabled=true;status.textContent='Saving your RSVP…';
   try{await post(Number(d.id),csrf,'answer',body,key);status.textContent='Your RSVP was saved.';await done();}
   catch(e){status.textContent=e.message;}finally{busy=false;delete form.dataset.saving;submit.disabled=false;}
  });
  return card;
 }
 function controls(parent,d,csrf,own,manager,refresh){
  if(!d.question&&!d.image_type)return;
  if(d.question===berryPoll && own){
   const standard=parent.querySelector('#ack-respond');if(standard)standard.hidden=true;
   if(d.release_state==='released'&&!d.withdrawn){
    if(d.events.some(e=>e.event_type==='answer'))parent.prepend(el('p','Your RSVP was saved.'));
    else if(d.status==='pending')parent.prepend(berryForm(d,csrf,refresh));
   }
   return;
  }
  const block=el('section');block.className='ack-material';const active=d.release_state==='released'&&!d.withdrawn;
  if(d.image_type&&(!d.withdrawn||manager))block.append(btn('View image',()=>view(d.id,csrf,own&&active)));
  if(d.question){
   block.append(el('h3','Question'),el('p',d.question));
   const status=el('p');status.setAttribute('role','status');const input=el('textarea');input.setAttribute('aria-label',own?'Your answer':'Owner reply');input.maxLength=6000;
   const answered=d.events.some(e=>e.event_type==='answer');
   const action=(title,kind,needsText)=>block.append(btn(title,async()=>{
    if(needsText&&!input.value.trim()){status.textContent='Write a message first.';input.focus();return;}
    const buttons=block.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
    try{await post(d.id,csrf,kind,needsText?input.value:'');status.textContent='Saved.';await refresh();}
    catch(e){status.textContent=e.message;}finally{buttons.forEach(b=>b.disabled=false);}
   }));
   if(active&&(own||manager&&answered)){block.append(input);if(own)action('Send answer','answer',true);
    if(manager&&answered){action('Acknowledge answer','answer_received',false);action('Don’t understand','answer_unclear',false);action('Send reply','answer_reply',true);}block.append(status);}
  }
  parent.prepend(block);
 }
 function popup(dialog,n,csrf){
  const f=dialog.querySelector('form'),b=el('section');
  if(n.question===berryPoll){
   dialog.classList.add('ack-berry-notice');
   const later=f.querySelector('[data-later]');
   const card=berryForm(n,csrf,()=>dialog.close(),()=>{if(!card.querySelector('form').dataset.saving)later.click();});
   dialog.addEventListener('cancel',e=>{if(card.querySelector('form').dataset.saving){e.preventDefault();e.stopImmediatePropagation();}});
   for(const child of dialog.children)child.hidden=true;
   dialog.setAttribute('aria-label','Berry Good Times outing RSVP');dialog.removeAttribute('aria-labelledby');
   dialog.append(card);return;
  }
  if(n.image_type){
   const row=el('div'),icon=el('span'),open=btn('View image',()=>view(n.id,csrf,true,true));
   row.className='ack-attachment-row';icon.className='ack-notice-icon';icon.setAttribute('aria-hidden','true');
   icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-4 5 6"/></svg>';
   open.setAttribute('aria-haspopup','dialog');row.append(icon,el('strong','Attached image'),open);b.append(row);
  }
  if(n.question){const q=el('div'),a=el('a','Answer this question');q.className='ack-notice-question';a.href=base+'index.php?record='+Number(n.id);q.append(el('p',n.question),a);b.append(q);}
  if(b.childElementCount){b.className='ack-material ack-notice-material';f.before(b);}
 }
 window.AckCommunication={setup,fields,controls,popup};
 const tip=document.querySelector('.ack-contact-tip');
 const trigger=document.querySelector('.ack-contact-launch'),panel=document.getElementById('ack-contact-options');
 if(trigger&&panel){
  let open=false;
  const position=()=>{
   if(!open)return;
   const r=trigger.getBoundingClientRect(),gap=8,pad=10,height=window.innerHeight;
   const above=r.top-pad,below=height-r.bottom-pad;
   const up=below<panel.scrollHeight+gap&&above>below;
   panel.style.maxHeight=Math.max(48,(up?above:below)-gap)+'px';
   panel.style.left=Math.max(pad,Math.min(r.right-panel.offsetWidth,document.documentElement.clientWidth-panel.offsetWidth-pad))+'px';
   panel.style.top=Math.max(pad,up?r.top-panel.offsetHeight-gap:r.bottom+gap)+'px';
  };
  const close=(focus=false)=>{
   if(!open)return;open=false;
   if(typeof panel.hidePopover==='function')panel.hidePopover();
   panel.hidden=true;trigger.setAttribute('aria-expanded','false');
   if(focus)trigger.focus({preventScroll:true});
  };
  trigger.addEventListener('click',e=>{
   if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
   e.preventDefault();if(open){close();return;}
   if(tip)tip.hidden=true;
   // Mount outside the scrolling header; native popovers also use the top layer.
   document.body.append(panel);open=true;panel.hidden=false;
   if(typeof panel.showPopover==='function')panel.showPopover();
   trigger.setAttribute('aria-expanded','true');position();panel.querySelector('a').focus({preventScroll:true});
  });
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!trigger.contains(e.target))close();},true);
  document.addEventListener('focusin',e=>{if(!panel.contains(e.target)&&!trigger.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(open&&e.key==='Escape'){e.preventDefault();close(true);}});
  panel.addEventListener('keydown',e=>{
   if(e.key!=='Tab')return;
   const links=panel.querySelectorAll('a');
   if(e.shiftKey&&document.activeElement===links[0]){e.preventDefault();close(true);}
   else if(!e.shiftKey&&document.activeElement===links[links.length-1]){
    const bell=document.querySelector('[data-notification-button]');if(bell){e.preventDefault();close();bell.focus();}
   }
  });
  panel.addEventListener('click',e=>{if(e.target.closest('a'))close(true);});
  window.addEventListener('resize',position);window.addEventListener('scroll',position,{capture:true,passive:true});
  window.addEventListener('pagehide',()=>close());
 }
 if(tip&&!matchMedia('(prefers-reduced-motion: reduce)').matches)setTimeout(()=>{if(document.hidden||trigger?.getAttribute('aria-expanded')==='true'||document.querySelector('dialog[open]'))return;
  try{if(Date.now()-Number(sessionStorage.getItem('ack-tip-at'))<1800000)return;sessionStorage.setItem('ack-tip-at',String(Date.now()));}catch{return;}
  tip.textContent=['Need assistance?','Have a quick question?','Want to report something?'][Math.floor(Math.random()*3)];tip.hidden=false;setTimeout(()=>tip.hidden=true,5000);},45000);
})();
