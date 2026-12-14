const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'chin-planner-'));
  const app = path.join(temp, 'public');
  fs.cpSync('standalone/miv', app, {recursive:true});
  fs.mkdirSync(path.join(temp,'.miv-shipping-private'));
  fs.writeFileSync(path.join(temp,'.miv-shipping-private/installed'),'1');
  fs.writeFileSync(path.join(app,'fixture.php'), `<?php
require __DIR__.'/bootstrap.php';require __DIR__.'/schema.php';install_schema();
$_SESSION['miv_user']=['id'=>1,'name'=>'Fixture'];
echo json_encode(['token'=>csrf(),'session'=>session_id()]);`);
  const router = path.join(temp,'router.php');
  fs.writeFileSync(router,`<?php
$_SERVER['HTTPS']='on';$path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
if($path==='/tracking')$path='/track.php';if($path==='/')$path='/index.php';
if(!str_ends_with($path,'.php'))return false;
require __DIR__.'/public'.$path;`);
  const php = spawn('php',['-d','session.save_path='+temp,'-S','127.0.0.1:18856','-t',app,router],{stdio:'ignore'});
  let browser;
  try {
    browser = await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
    const p = await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    const url='http://127.0.0.1:18856';
    const fixture=await (await p.request.get(url+'/fixture.php')).json();
    // The disposable PHP server uses HTTP loopback. Install its fixture session
    // explicitly so browser versions agree on the secure-cookie localhost rule.
    await p.context().addCookies([{name:'MIV_STANDALONE',value:fixture.session,url,httpOnly:true,secure:false}]);
    const csrf=fixture.token;
    const bank=await p.request.post(url+'/api.php',{headers:{'X-MIV-CSRF':csrf},data:{action:'invoice_bank_save',bank:'Test Bank',account_name:'Sample',account_number:'000000001',branch_code:'12345'}});
    assert.equal(bank.status(),200,await bank.text());
    await p.goto(url+'/');
    await p.waitForURL('**/planner.php');
    p.setDefaultTimeout(4500)
    p.on('pageerror',e=>console.error(e.message))
    p.on('response',r=>{if(r.status()>=400)console.error(r.status(),r.url())})
    const ev=expr=>p.evaluate(s=>window.eval(s),expr)
    const wait=async()=>{await p.waitForTimeout(90);await p.waitForFunction(()=>ready&&!busy)}
    const a=async s=>{await p.locator('[data-a="'+s+'"]:visible').first().click();await wait()}
    const fill=async data=>{for(const [k,v] of Object.entries(data))await p.locator('#entry [name="'+k+'"]').fill(String(v))}
    const submit=async()=>{
      await p.locator('dialog button[type=submit]').click()
      await wait()
      assert.equal(await p.locator('dialog[open]').count(),0,await p.locator('dialog').textContent())
    }
    const go=async s=>{await p.goto(url+'/planner.php#'+s);await wait()}
    await wait()
    assert.equal(await ev('db.orders.length'),0)
    assert.equal(await p.locator('.nav svg').first().evaluate(x=>x.getBoundingClientRect().width),16)
    await a('new');await fill({customer:'Test Customer',phone:'12345',name0:'Dress',qty0:4,weight0:.6,price0:35})
    await a('additem')
    await fill({name0:'Top',weight0:.3,price0:21})
    await submit()
    const id=await ev('key')
    assert(id.startsWith('q'))
    await a('issue:'+id);await submit()
    await a('edit:'+id);await fill({price1:30});await submit()
    assert.equal(await ev('db.orders[0].q.items[1].price'),35)
    assert.equal(await ev('db.orders[0].invoice.items[1].price'),30)
    await a('pay:'+id);await fill({amt:30});await submit()
    assert(!await ev('funded(db.orders[0])'))
    await a('pay:'+id);await submit();await a('buy:'+id);await submit()
    console.log('Verified native quotes, invoicing and receipts')
    await a('receive:'+id);await fill({q0:0,q1:2,tracking:'TRACK800',weight:1.2,loc:'F24'});await submit()
    assert.equal(await ev('remaining(db.orders[0])'),3)
    await a('receive:'+id);await fill({tracking:'TRACK801',weight:1.5,loc:'F25'});await submit()
    await go('shipments');await a('batchForm');await submit()
    const bid=await ev('key')
    await a('allocate:'+bid)
    for(const n of ['P'+id+'-1','P'+id+'-2'])await p.locator('#entry [name="'+n+'"]').check()
    await submit()
    const tail=id+':P'+id+'-2'
    await a('exception:'+tail);await a('hold:'+tail)
    for(let i=1;i<=6;i++){await a('event:'+bid+':'+i);await submit()}
    assert.deepEqual(await ev('db.orders[0].parcels.map(stage)'),[6,0])
    await a('exception:'+tail);await a('sync:'+tail);await submit()
    await go('warehouse/ready')
    await a('notice:'+id+':P'+id+'-1');await submit()
    await a('handover:'+id+':P'+id+'-1');await fill({proof:'RC-100'});await submit()
    await a('handover:'+tail);await fill({proof:'RC-101'});await submit()
    await p.reload();await wait()
    assert(await ev('complete(db.orders[0])'))
    const number=await ev('db.orders[0].number')
    await p.goto(url+'/tracking')
    await p.locator('[name=number]').fill(number)
    await p.locator('#mtLookupForm button').click()
    await p.waitForSelector('.studioHistory')
    const summary=await p.locator('body').innerText()
    assert(summary.includes('Collected')&&!summary.includes('RC-100')&&!summary.includes('TRACK800')&&!summary.includes('Test Customer'))
    console.log('Verified warehouse, batch, hold and public tracking')
    await go('home')
    for(const width of [320,390,768,1024,1440]){
     await p.setViewportSize({width,height:844})
     for(const route of ['home','orders','order/'+id,'shipments','batch/'+bid,'warehouse','more']){
       await go(route)
       assert(await ev('document.documentElement.scrollWidth<=innerWidth+1'),route+' overflow at '+width)
       assert(!await ev("document.body.innerText.includes('NaN')"))
     }
    }
    await p.locator('[data-a="go:budget"]').click()
    await p.waitForSelector('.money-grid'); await p.setViewportSize({width:390,height:844}); await p.waitForTimeout(350); await p.screenshot({path:path.join(os.tmpdir(),'budgettest.png')})
    assert.equal(await p.locator('.studioNav:visible').count(),1)
    assert.equal(await p.locator('.miv-tabs:visible').count(),0)
    assert.deepEqual(errors,[])
    console.log('Verified compact layout and connected Budget')
  } finally {
    if(browser)await browser.close();
    php.kill();fs.rmSync(temp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
