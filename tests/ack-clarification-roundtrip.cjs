// Two independent browser sessions, production popup code and production Service against isolated MariaDB.
const {chromium}=require('playwright'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{execFile,execFileSync}=require('node:child_process');
const phpDir=process.env.ACK_TEST_PHP_DIR,php=phpDir?path.join(phpDir,'php.exe'):'php',options=phpDir?['-n','-d','extension_dir='+path.join(phpDir,'ext'),'-d','extension=pdo_mysql']:[];
const service=(actor,action,data={})=>JSON.parse(execFileSync(php,[...options,path.join(__dirname,'fixtures/clarification-service-cli.php'),String(actor),action],{input:JSON.stringify(data),encoding:'utf8'}));
// A waiting recipient must not block the sender's browser route.
function requestService(actor,action,data){
 return new Promise((resolve,reject)=>{
  const child=execFile(php,[...options,path.join(__dirname,'fixtures/clarification-service-cli.php'),String(actor),action],{encoding:'utf8'},(error,stdout)=>{
   if(error)return reject(error);
   try{resolve(JSON.parse(stdout));}catch(e){reject(e);}
  });
  child.stdin.end(JSON.stringify(data));
 });
}
const script=fs.readFileSync(path.join(process.env.NOTICE_ASSETS||path.join(__dirname,'../assets'),'js/acknowledgments-popup.js'),'utf8');
assert.equal(fs.readFileSync(path.join(__dirname,'../assets/js/ack-anonymous-thread.js'),'utf8').trimEnd().replace(/\r\n/g,'\n'),fs.readFileSync(path.join(__dirname,'../standalone/ack-anonymous/thread.js'),'utf8').trimEnd().replace(/\r\n/g,'\n'),'The independently published anonymous clients must match');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
 try{
  const id=Number(service(71,'seed').id);
  async function login(actor,width){
   const page=await browser.newPage({viewport:{width,height:820}});page.setDefaultTimeout(16000);
   await page.route('https://notice.test/**',async route=>{
    const u=new URL(route.request().url());
    if(u.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/acknowledgments.css"><link rel="stylesheet" href="/ack-communication.css"><script>window.HambelelaPortalUser={id:${actor+(process.env.NOTICE_ASSETS?1000:0)}}</script><script defer src="/popup.js"></script><section id="ack-response-chats" hidden><div data-chat-items></div></section>`});
    if(['/acknowledgments.css','/ack-communication.css'].includes(u.pathname))return route.fulfill({contentType:'text/css',body:fs.readFileSync(path.join(__dirname,'../assets/css',u.pathname.slice(1)))});
    if(u.pathname==='/popup.js')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:script});
    if(!u.pathname.endsWith('/api.php'))return route.fulfill({status:404,body:''});
    const result=await requestService(actor,u.searchParams.get('action'),{...Object.fromEntries(u.searchParams),...(route.request().postDataJSON()||{})});
    return route.fulfill({status:result.error?403:200,json:result});
   });
   await page.goto('https://notice.test/');return page;
  }
  const employee=await login(72,390),admin=await login(71,1440);
  const form=p=>p.locator('dialog[open]');
  await form(employee).getByRole('button',{name:'I Don’t Understand'}).click();
  await form(employee).locator('textarea').fill('Which blue tray?');
  await form(employee).getByRole('button',{name:'Send clarification'}).click();
  await form(admin).getByText('Which blue tray?',{exact:false}).waitFor();
  assert((await form(admin).innerText()).includes('Fixture Employee'));
  assert((await form(admin).innerText()).includes('Check the blue tray.'));
  const turn=service(71,'clarification_poll').turn;
  assert.equal(service(3,'clarification_poll').turn,null);
  await form(admin).getByRole('button',{name:'Respond Later'}).click();await form(admin).waitFor({state:'detached'});
  assert.equal(service(71,'clarification_poll').turn,null);
  assert.equal(service(71,'detail',{id}).status,'clarification');
  await employee.close(); // Employee offline when management replies from the existing Acknowledgments section.
  const reply={recipient_id:id,expected_event:Number(turn.event_id),action:'reply',message:'Use the dispatch tray.',request_key:require('crypto').randomUUID()};
  assert(service(71,'respond',reply).ok);assert(service(71,'respond',reply).ok);
  const phone=await login(72,390);
  await form(phone).getByText('Use the dispatch tray.',{exact:false}).waitFor();
  assert((await form(phone).innerText()).includes('Which blue tray?'));
  await form(phone).getByRole('button',{name:'I Still Don’t Understand'}).click();
  await form(phone).locator('textarea').fill('Which shelf?');
  await form(phone).getByRole('button',{name:'Send clarification'}).click();
  await form(admin).getByText('Which shelf?',{exact:false}).waitFor();
  await form(admin).locator('textarea').fill('Top shelf.');
  await form(admin).getByRole('button',{name:'Send reply'}).click();
  await form(phone).getByText('Top shelf.',{exact:false}).waitFor();
  assert(service(71,'respond',{...reply,request_key:require('crypto').randomUUID()}).error,'Old form cannot reply to newer turn');
  await phone.reload();await form(phone).getByText('Top shelf.',{exact:false}).waitFor();
  assert.equal(service(72,'detail',{id}).status,'pending');
  await form(phone).getByRole('button',{name:'I Understand / Acknowledge'}).click();await form(phone).waitFor({state:'detached'});
  const record=service(72,'detail',{id});
  assert.equal(record.status,'acknowledged');
  assert.deepEqual(record.events.filter(e=>['clarify','reply','acknowledge'].includes(e.event_type)).map(e=>e.event_type),['clarify','reply','clarify','reply','acknowledge']);
  assert.equal(service(72,'clarification_poll').turn,null);assert.equal(service(71,'clarification_poll').turn,null);
  console.log('PASS: automatic bidirectional prompts, deferred/offline delivery, repeated turns, stale and duplicate responses, explicit acknowledgment and original history.');
  const recipient=72+(process.env.NOTICE_ASSETS?1000:0);
  service(71,'chat_start',{employee:recipient,message:'Which shelf is ready?',request_key:require('crypto').randomUUID()});
  await form(phone).getByText('Which shelf is ready?',{exact:true}).waitFor();
  assert.equal(await form(phone).getByRole('checkbox').count(),0);
  await form(phone).getByRole('button',{name:'Respond Later'}).click();
  await phone.locator('#ack-response-chats button').filter({hasText:'Awaiting Employee Response'}).click();
  await form(phone).locator('textarea').fill('The top shelf.');
  await form(phone).getByRole('button',{name:'Reply'}).click();
  await form(admin).getByRole('button',{name:'Open conversation'}).click();
  await form(admin).getByText('The top shelf.',{exact:true}).waitFor();
  await form(admin).locator('textarea').fill('Is it labelled?');
  await form(admin).getByRole('button',{name:'Send Reply'}).click();
  await form(phone).getByText('Is it labelled?',{exact:true}).waitFor();
  await form(phone).locator('textarea').fill('Yes, it is.');
  await form(phone).getByRole('button',{name:'Reply'}).click();
  await form(admin).getByRole('button',{name:'Open conversation'}).click();
  await form(admin).getByText('Yes, it is.',{exact:true}).waitFor();
  await form(admin).getByRole('button',{name:'End Conversation'}).click();
  await form(admin).waitFor({state:'detached'});
  assert.equal(service(71,'chat_list').chats[0].status,'Closed by Management');
  await form(phone).getByRole('heading',{name:'Closed by Management'}).waitFor();
  assert.equal(await form(phone).locator('textarea:visible').count(),0);
  await form(phone).getByRole('button',{name:'Close',exact:true}).click();
  service(71,'chat_start',{employee:recipient,message:'Read the update?',request_key:require('crypto').randomUUID()});
  const checkRow=async p=>{const boxes=await form(p).locator('footer button').filter({hasNotText:/Delete/}).evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().toJSON()));assert.equal(boxes.length,3);assert(boxes.every((b,i)=>b.y===boxes[0].y&&b.height===boxes[0].height&&(!i||b.left>=boxes[i-1].right)));};
  await form(phone).getByRole('button',{name:'Acknowledge',exact:true}).waitFor();await checkRow(phone);
  await form(phone).getByRole('button',{name:'Acknowledge',exact:true}).click();
  await form(admin).getByRole('heading',{name:'Closed – Acknowledged'}).waitFor();
  assert.equal(await form(admin).locator('textarea:visible').count(),0);
  await form(admin).getByRole('button',{name:'Close',exact:true}).click();
  // Send just after the idle check. Only the live listener can beat the old four-second timer.
  await admin.waitForResponse(r=>new URL(r.url()).searchParams.get('action')==='clarification_poll');
  service(72,'assistance_start',{message:'Need a delivery tray',request_key:require('crypto').randomUUID()});
  await form(admin).getByText('Need a delivery tray',{exact:true}).waitFor({timeout:2500});await checkRow(admin);
  await form(admin).locator('textarea').fill('Use the green tray.');await form(admin).getByRole('button',{name:'Send Reply'}).click();
  await form(phone).getByText('Use the green tray.',{exact:true}).waitFor({timeout:2500});await checkRow(phone);
  await form(phone).getByRole('button',{name:'Acknowledge',exact:true}).click();
  await form(admin).getByRole('heading',{name:'Closed – Acknowledged'}).waitFor();
  assert.equal(await form(admin).locator('textarea:visible').count(),0);
  await form(admin).getByRole('button',{name:'Close',exact:true}).click();
  const code=require('crypto').randomBytes(16).toString('hex');service(72,'unnamed_report',{action:'submit',code,body:'Anonymous question A'});
  await phone.addScriptTag({path:path.join(__dirname,'../standalone/ack-anonymous/thread.js')});
  await phone.evaluate(c=>window.anonymousConversation(async b=>{const r=await fetch('/api.php?action=unnamed_report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});const d=await r.json();if(!r.ok)throw Error(d.error);return d;},document.createElement('p')).watch(c),code);
  await form(admin).getByRole('button',{name:'Open conversation'}).click();await form(admin).locator('textarea').fill('Anonymous answer one');await form(admin).getByRole('button',{name:'Send reply'}).click();await form(admin).waitFor({state:'detached'});
  await form(phone).getByText('Anonymous answer one',{exact:true}).waitFor();await form(phone).locator('textarea').fill('Anonymous question B');await form(phone).getByRole('button',{name:'Reply',exact:true}).click();await form(phone).waitFor({state:'detached'});
  await form(admin).getByRole('button',{name:'Open conversation'}).click();await form(admin).locator('textarea').fill('Anonymous answer two');await form(admin).getByRole('button',{name:'Send reply'}).click();
  await form(phone).getByText('Anonymous answer two',{exact:true}).waitFor();await form(phone).getByRole('button',{name:'Acknowledge'}).click();
  await form(admin).getByRole('button',{name:'Open conversation'}).click();await form(admin).getByRole('heading',{name:'Closed – Acknowledged'}).waitFor();assert.equal(await form(admin).locator('textarea:visible').count(),0);
  console.log('PASS: anonymous reporter and owner exchange multiple replies and receive explicit closure without identifying the reporter.');
  console.log('PASS: mobile employee and desktop owner exchange four messages in one private chat, defer, reopen and resolve explicitly.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
