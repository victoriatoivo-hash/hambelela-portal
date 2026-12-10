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
    const button=(name,scope=p)=>scope.getByRole('button',{name,exact:true});
    const modal=p.getByRole('dialog');
    const field=name=>modal.getByLabel(name,{exact:true});
    await button('Add a quote').click();
    await field('Customer name').fill('Fixture customer');
    await field('Item').fill('Tote bag');await field('Weight (kg)').fill('2');await field('Goods price (CNY)').fill('80');
    await button('Add an item',modal).click();
    const first=modal.locator('.item').first();
    await first.getByLabel('Item',{exact:true}).fill('Pouch');
    await first.getByLabel('Weight (kg)').fill('1');
    await first.getByLabel('Goods price (CNY)').fill('20');
    await modal.getByRole('radio',{name:'Delivery only'}).check();
    assert.equal(await first.getByLabel('Goods price (CNY)').isVisible(),false);
    await button('Save quote',modal).click();
    await p.getByRole('heading',{name:'Fixture customer'}).waitFor();
    await button('Issue invoice').click();await button('Issue invoice',modal).click();
    await button('Edit invoice').click();assert.equal(await modal.locator('.item').first().getByLabel('Item',{exact:true}).inputValue(),'Pouch');
    await modal.getByRole('radio',{name:'Goods + delivery'}).check();
    await button('Save changes',modal).click();
    await button('Confirm payment').click();
    const date=new Date(Date.now()-3*86400000).toISOString().slice(0,10);
    await field('Received at (Namibia time)').fill(date+'T10:00');
    await field('Amount received (N$)').fill('20');await field('Payment reference').fill('Fixture partial');
    await button('Record payment',modal).click();await modal.waitFor({state:'hidden'});
    await p.waitForFunction(()=>document.querySelector('#detail .split').textContent.includes('20.00'));
    await button('Confirm payment').click();
    await field('Received at (Namibia time)').fill(date+'T11:00');await field('Payment reference').fill('Fixture balance');
    await button('Record payment',modal).click();
    await button('Update shipment').waitFor();
    for(const width of [320,390,768,1360]){
      await p.setViewportSize({width,height:844});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Unexpected page overflow at '+width);
      if(width<=720){
        const box=await p.locator('.bottomnav').boundingBox();
        assert(box&&Math.abs(844-box.y-box.height)<15,'Navigation should sit at bottom');
      }
    }
    await button('Update shipment').click();
    await p.waitForURL('**/shipments.php?id=*');
    const when=new Date(Date.now()-86400000).toISOString().slice(0,10);
    const form=p.locator('form').filter({has:p.locator('button[name=stage][value=ordered]')});
    await form.locator('[name=day]').fill(when);await form.locator('[name=clock]').fill('15:20');
    await form.locator('button[name=stage][value=ordered]').click();
    await p.getByText('Correct a shipment time',{exact:true}).click();
    const fix=p.locator('form').filter({has:p.locator('input[name=action][value=correct_time]')});
    await fix.locator('[name=day]').fill(when);await fix.locator('[name=clock]').fill('15:30');
    await fix.locator('[name=reason]').fill('Private courier log');
    await fix.getByRole('button',{name:'Save correction'}).click();
    await p.goto(url+'/planner.php');await button('View customer tracking').click();
    await p.locator('.mt-confirmed-timeline').waitFor();
    assert.match(await p.locator('.mt-confirmed-timeline').textContent(),/15:30 CAT/);
    assert.doesNotMatch(await p.locator('body').textContent(),/Private courier log|Fixture customer/);
    assert.deepEqual(errors,[]);
    console.log('PASS: authenticated planner, both services, invoice revision, partial/full payments, actual time correction, public tracking, responsive bottom navigation');
  } finally {
    if(browser)await browser.close();
    php.kill();fs.rmSync(temp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
