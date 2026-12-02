'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const popup=fs.readFileSync('assets/js/acknowledgments-popup.js','utf8'),communication=fs.readFileSync('assets/js/ack-communication.js','utf8');
async function scenario(path,blocked=false){
 const dom=new JSDOM('<main></main>',{url:'https://portal.example'+path,runScripts:'dangerously',pretendToBeVisual:true});
 const w=dom.window,d=w.document,requests=[];let released=false,answered=false,acquired=null;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.PortalNoticeGate={acquire:key=>{if(acquired)return false;acquired=key;return true;},release:key=>{if(acquired===key)acquired=null;}};
 const notice={id:73,title:'Synthetic RSVP',question:'Berry Good Times | RSVP v1',message_html:'<p>Outing</p>',required:false,image_type:'image/png'};
 w.fetch=async(url,opt={})=>{
  const u=new URL(url,w.location.href),action=u.searchParams.get('action'),body=opt.body?JSON.parse(opt.body):null;requests.push({action,body});
  let result={csrf:'csrf',session:'session',notice:null,pending:0};
  if(action==='popup'||action==='popup_alternative'){result.notice=released&&!answered&&!body?.snoozed?.includes(73)?notice:null;result.private_prompt=released?{id:99,topic:2}:null;}
  if(action==='private_claim')result.claimed=false;
  if(action==='respond'){assert.equal(body.action,'answer');assert.equal(body.recipient_id,73);answered=true;result.ok=true;}
  return {ok:true,headers:{get:()=> 'application/json'},json:async()=>result};
 };
 function load(text){const script=d.createElement('script');script.dataset.base='';script.textContent=text;d.body.append(script);}
 load(communication);load(popup);
 const flush=()=>new Promise(r=>setTimeout(r,35));await flush();
 assert(!d.querySelector('.ack-berry-card'),'no popup before release');
 let other;if(blocked){other=d.createElement('dialog');d.body.append(other);other.showModal();}
 released=true;w.dispatchEvent(new w.Event('focus'));await flush();
 if(blocked){assert(!d.querySelector('.ack-berry-card'),'do not interrupt active form');other.close();other.remove();await flush();}
 const dialog=d.querySelector('.ack-berry-notice[open]');assert(dialog,'released RSVP appears on '+path);
 assert.equal(dialog.querySelectorAll('.ack-berry-card fieldset').length,4);
 assert(!requests.some(x=>x.action==='private_claim'),'private conversation did not preempt RSVP');
 const form=dialog.querySelector('.ack-berry-card form');form.querySelector('[name=attendance]').click();
 form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await flush();
 assert(answered);assert(!d.querySelector('.ack-berry-notice[open]'),'saved RSVP closes');assert.equal(requests.filter(x=>x.action==='respond').length,1);
 dom.window.close();
}
(async()=>{await scenario('/dashboard.php');await scenario('/apps/acknowledgments/index.php',true);console.log('PASS: released RSVP automatically opens on dashboard and Acknowledgments after active modal closes, no duplicate response.');})().catch(e=>{console.error(e);process.exitCode=1;});
