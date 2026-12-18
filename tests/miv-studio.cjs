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
    const expectFreightFee=async scope=>{
      const rows=p.locator(scope+' .money .between').filter({hasText:'Alipay on China freight (3%)'})
      assert.equal(await rows.count(),1)
      assert.equal(await rows.locator('b').textContent(),'N$ 18.23')
    }
    // N$607.50 of China freight rounds up to N$18.23, with no fee on the Namibia leg.
    await expectFreightFee('#costs')
    assert.equal(await ev("price({service:'delivery',rates:{...defaultRates,fee:'both'},items:[unit('Parcel',1,1,100)]}).fee"),675)
    assert.deepEqual(await ev("alipayFees('both',10000,20000)"),{mode:'both',goods:200,freight:600,cents:800})
    assert.equal(await p.locator('#quoteTotal').textContent(),'N$ 1,282.41')
    await p.getByText('Rates and fees',{exact:true}).click()
    const feeChoice=p.locator('#entry [name=fee]')
    await feeChoice.selectOption('both_3')
    const expectGoodsFee=async(scope,amount)=>{
      const rows=p.locator(scope+' .money .between').filter({hasText:'Alipay on goods (3%)'})
      assert.equal(await rows.count(),1)
      assert.equal(await rows.locator('b').textContent(),'N$ '+amount)
    }
    await expectGoodsFee('#costs','12.08')
    await p.locator('#entry [name=service]').selectOption('delivery')
    await expectFreightFee('#costs')
    assert.equal(await p.locator('#costs').getByText(/Alipay on goods/).count(),0)
    await p.locator('#entry [name=service]').selectOption('goods')
    await expectGoodsFee('#costs','12.08')
    await submit()
    const id=await ev('key')
    assert(id.startsWith('q'))
    const savedQuote=await ev('db.orders[0].raw')
    assert.equal(savedQuote.alipay.freight,1823)
    assert.equal(savedQuote.alipay.goods,1208)
    assert.equal(savedQuote.alipay.cents,3031)
    assert.equal(savedQuote.total,1294.49)
    await expectGoodsFee('main','12.08')
    await expectFreightFee('main')
    await a('issue:'+id)
    await expectFreightFee('dialog')
    await expectGoodsFee('dialog','12.08')
    await submit()
    assert.equal(await ev('db.orders[0].original.total_cents'),Math.round(savedQuote.total*100))
    assert.equal(await ev('db.orders[0].original.alipay_freight_cents'),1823)
    assert.equal(await ev('db.orders[0].original.alipay_goods_cents'),1208)
    await a('edit:'+id);await fill({price1:30});await submit()
    assert.equal(await ev('db.orders[0].q.items[1].price'),35)
    assert.equal(await ev('db.orders[0].invoice.items[1].price'),30)
    for(const kind of ['Invoice','Quote']){
      const [file]=await Promise.all([p.waitForEvent('download'),a('download:'+id+':'+kind)])
      assert(file.suggestedFilename().endsWith('.pdf'))
      assert.equal(await p.locator('dialog[open]').count(),0)
    }
    const pdf=async(kind,orderId)=>{
      assert.equal(new URL(p.url()).pathname,'/planner.php')
      assert.equal(await p.locator('.document').count(),1)
      if(orderId===id){
        await expectFreightFee('.document')
        await expectGoodsFee('.document',kind==='Invoice'?'10.58':'12.08')
      }
      assert(await p.locator('.document').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      const [download]=await Promise.all([p.waitForEvent('download',{timeout:6000}),a('pdf:'+orderId+':'+kind)])
      assert(download.suggestedFilename().endsWith('.pdf'))
      assert(fs.readFileSync(await download.path()).toString('ascii',0,4)==='%PDF')
    }
    const uid=await ev('db.orders[0].raw.id'),iid=await ev('db.orders[0].original.id')
    await go('orders/invoices')
    await a('doc:'+id+':Invoice')
    assert((await p.locator('.document').textContent()).includes('Test Bank'))
    await p.screenshot({path:'/tmp/doc390.png'})
    await pdf('Invoice',id)
    await a('close')
    await go('orders/quotes')
    await a('doc:'+id+':Quote')
    await pdf('Quote',id)
    await a('docInvoice:'+id+':Quote')
    await a('edit:'+id+':Invoice')
    assert.equal(await p.locator('[name=price1]').inputValue(),'30')
    await a('close')
    for(const args of ['invoice='+iid+'#invoices','quote='+uid+'#saved','edit_invoice='+iid+'#invoices']){
      await p.goto(url+'/?classic=1&'+args)
      await p.waitForFunction(()=>location.pathname==='/planner.php'&&location.hash.startsWith('#order/')).catch(async err=>{console.log(p.url(),(await p.locator('body').innerText()).slice(0,180));throw err})
      await wait()
      assert.equal(await ev('key'),id)
      assert.equal(await p.locator(args.includes('edit_')?'dialog[open] #entry':'dialog[open] .document').count(),1)
      await a('close')
    }
    console.log('Verified Studio document previews, PDF downloads, calculator and bookmarked links')
    await a('pay:'+id);await fill({amt:30});await submit()
    assert(!await ev('funded(db.orders[0])'))
    await a('pay:'+id);await submit();await a('buy:'+id);await submit()
    console.log('Verified native quotes, invoicing and receipts')
    await a('receive:'+id);await fill({q0:0,q1:2,tracking:'TRACK800',weight:1.2,loc:'F24'});await submit()
    assert.equal(await ev('remaining(db.orders[0])'),3)
    await a('receive:'+id);await fill({tracking:'TRACK801',weight:1.5,loc:'F25'});await submit()
    await go('shipments/batches')
    assert((await p.locator('#results').innerText()).includes('No shipment batches yet'))
    await p.locator('#results [data-a="go:shipments/all"]').click();await wait()
    assert.equal(await p.locator('#results .shipCard').count(),2)
    await go('shipments');await a('batchForm');await submit()
    const bid=await ev('key')
    await a('allocate:'+bid)
    for(const n of ['P'+id+'-1','P'+id+'-2'])await p.locator('#entry [name="'+n+'"]').check()
    await submit()
    const tail=id+':P'+id+'-2'
    await a('exception:'+tail);await a('hold:'+tail)
    for(let i=1;i<=6;i++){
      if(i===3){
        await a('event:'+bid+':warehouse_sa');await a('when:now');await submit()
        await a('event:'+bid+':still_warehouse_sa');await a('when:now');await submit()
        await a('dropBatch:batch:'+bid+':still_warehouse_sa');await fill({reason:'Entered twice'})
        await p.locator('[name=verified], #entry input[type=checkbox]').check();await submit()
        await a('event:'+bid+':awaiting_collection_sa');await a('when:now')
        await fill({pickup_eta:await ev('stamp(1,"11:30")')});await submit()
        assert((await p.locator('#app').innerText()).includes('11:30'))
        await a('event:'+bid+':sa');await a('when:now');await submit()
      }
      await a('event:'+bid+':'+i);await a('when:now');await submit()}
    assert.deepEqual(await ev('db.orders[0].parcels.map(stage)'),[6,0])
    const checkBatch=async()=>{
      const number=await ev('db.orders[0].number')
      await p.goto(url+'/tracking')
      if(await p.getByText('Track another invoice').isVisible())await p.getByText('Track another invoice').click()
      await p.locator('[name=number]').fill(number)
      await p.locator('#mtLookupForm button').click()
      await p.waitForSelector('.studioHistory')
      return p.locator('body').innerText()
    }
    assert((await checkBatch()).includes('Only Parcel 1 is ready for collection.'))
    const [readyCard,heldCard]=await p.locator('.parcel-card').allInnerTexts()
    assert(readyCard.includes('2 ×')&&readyCard.includes('Dress')&&!readyCard.includes('Top')&&readyCard.includes('arrange collection of Parcel 1'))
    assert(heldCard.includes('Top')&&!/arrange collection|Ready for collection|South Africa|Expected in Namibia/.test(heldCard))
    await go('batch/'+bid)
    await a('exception:'+tail);await a('sync:'+tail);await submit()
    await go('warehouse/ready')
    await a('notice:'+id+':P'+id+'-1');await submit()
    await a('handover:'+id+':P'+id+'-1');await fill({proof:'RC-100'});await submit()
    await a('handover:'+tail);await fill({proof:'RC-101'});await submit()
    await p.reload();await wait()
    assert(await ev('complete(db.orders[0])'))
    const summary=await checkBatch()
    assert(summary.includes('All parcels have been handed over.')&&!summary.includes('arrange collection'))
    assert(summary.includes('Collected in South Africa')&&summary.includes('Collected')&&!summary.includes('RC-100')&&!summary.includes('TRACK800')&&!summary.includes('Test Customer'))
    assert(summary.includes('At warehouse')&&summary.includes('Awaiting collection')&&!summary.includes('Still at warehouse')&&!summary.includes('Estimated collection in South Africa'))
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
    // Create a shipment through the existing tracker to verify pre-Studio records.
    const past=await ev("stamp(-4).slice(0,10)"),yesterday=await ev("stamp(-1).slice(0,10)")
    await go('orders')
    await a('new')
    await fill({customer:'Existing Customer',phone:'12345',name0:'Scarf',weight0:.5,price0:20})
    await submit()
    const archiveId=await ev('key')
    await a('issue:'+archiveId);await fill({at:past});await submit()
    const archiveInvoice=await ev('order(key).original.id'),trackingNumber=await ev('order(key).number')
    await a('pay:'+archiveId);await fill({at:past+'T08:15'});await submit()
    const send=async data=>{const res=await p.request.post(url+'/shipments.php',{form:{csrf,invoice_id:archiveInvoice,studio:1,...data}});assert.equal(res.status(),200,await res.text())}
    const archiveParcel=await ev('order(key).routes[0].id')
    const parcel=archiveId+':'+archiveParcel
    const advance=async(stage,clock)=>{
      const version=await ev('order(key).routes[0].version')
      await send({action:'update',stage,clock,day:past,parcel_id:archiveParcel,version,note:'Previous dispatch'})
      await p.reload();await wait()
    }
    await advance('ordered','09:15')
    const tools=await (await p.request.get(url+'/shipments.php?id='+archiveInvoice+'&tools=receiving')).text()
    const line_key=tools.match(/name="line_key" value="([a-z0-9]+)"/)[1]
    await send({action:'receive_item',line_key,quantity:1,received_before:0,received_on:past})
    await send({action:'allocate_items',parcel_id:archiveParcel,version:await ev('order(key).routes[0].version'),['allocation['+line_key+']']:1})
    await p.reload();await wait()
    await advance('shipped','10:00')
    await advance('arrived_sa','14:10')
    await p.goto(url+'/shipments.php?id='+archiveInvoice)
    await p.waitForURL('**/planner.php#shipment/'+archiveInvoice);await wait()
    await a('contact:'+archiveId)
    await fill({name:'Customer Contact',phone:'11111',address:'Counter 2'})
    await submit()
    await go('home');await a('go:shipments/sa')
    assert((await p.locator('#results').innerText()).includes('Customer Contact'))
    await p.screenshot({path:'/tmp/ship-list.png'})
    await a('go:shipment/'+archiveInvoice)
    await p.screenshot({path:'/tmp/ship-detail.png',fullPage:true})
    await a('tools:'+parcel)
    await p.waitForSelector('.receivingTools .mt-parcel-items')
    await a('close')
    await a('milestone:'+parcel+':collected_sa')
    assert.equal(await p.locator('[name=at]').inputValue(),'')
    await a('when:yesterday')
    assert((await p.locator('[name=at]').inputValue()).startsWith(yesterday))
    await fill({at:yesterday+'T13:20'})
    await submit()
    await a('correct:'+parcel+':collected_sa')
    await fill({at:yesterday+'T13:05',reason:'Actual time from receipt'})
    await submit()
    await p.reload();await wait()
    assert.deepEqual(await ev('db.orders.find(x=>x.original?.id===Number(key)).routes[0].times.collected_sa'),[yesterday,'13:05'])
    for(const width of [320,390,1024]){
      await p.setViewportSize({width,height:844})
      assert(await ev('document.documentElement.scrollWidth<=innerWidth+1'),'shipment detail overflow '+width)
    }
    await p.goto(url+'/tracking')
    if(await p.getByText("Track another invoice").isVisible())await p.getByText("Track another invoice").click()
    await p.locator('[name=number]').fill(trackingNumber)
    await p.locator('#mtLookupForm button').click()
    await p.waitForSelector('.mt-confirmed-timeline')
    const customerText=await p.locator('body').innerText()
    assert(customerText.includes('13:05 CAT')&&customerText.includes('Collected in South Africa')&&!customerText.includes('Counter 2'))
    console.log('Verified shipment locations, previous parcels, delivery contacts and backdated SA tracking')
    // A third invoice only has a private upload, with no dated milestone yet.
    await go('orders')
    await a('new')
    await fill({customer:'Upload Example',phone:'12345',name0:'Shoes',weight0:1,price0:60})
    await submit()
    const uploadId=await ev('key')
    await a('issue:'+uploadId);await submit()
    await a('pay:'+uploadId);await submit()
    const uploadInvoice=await ev('order(key).original.id')
    fs.writeFileSync(path.join(app,'seed-upload.php'),`<?php
require __DIR__.'/bootstrap.php';require __DIR__.'/tracking-store.php';
require_role('owner_admin');
$invoice=${uploadInvoice};
$parcel=mt_parcels($invoice)[0];
mt_save($invoice,1,['action'=>'update','parcel_id'=>$parcel['id'],'version'=>$parcel['version'],'kind'=>'photo','day'=>date('Y-m-d')],['fixture']);
echo 'ok';`)
    assert.equal(await (await p.request.post(url+'/seed-upload.php')).text(),'ok')
    await p.goto(url+'/shipments.php')
    await p.waitForURL('**/planner.php#shipments');await wait()
    assert.equal(await ev('key'),'all')
    for(const route of ['shipments/all','shipments/tracked']){
      await go(route)
      await p.reload();await wait()
      assert.equal(await p.locator('#results .shipCard').count(),4) // two completed, one in SA, one upload
      assert.equal(await p.locator('.link[data-a="go:shipments/tracked"]').innerText(),'3 tracked orders')
      for(const i of [iid,archiveInvoice,uploadInvoice])assert(await p.locator('#results [data-a="go:shipment/'+i+'"]').count())
    }
    await a('go:shipment/'+uploadInvoice)
    await a('tools:'+uploadId+':'+await ev('order("'+uploadId+'").routes[0].id'))
    await p.waitForSelector('.receivingTools .mt-photo',{state:'attached'})
    await a('close')
    await go('shipments/active')
    assert.equal(await p.locator('#results .shipCard').count(),2)
    await go('shipments/all')
    await p.locator('#search').fill('nothing matches')
    await p.locator('#results [data-a="go:shipments/all"]').click()
    assert.equal(await p.locator('#results .shipCard').count(),4)
    await go('shipments/batches')
    assert.equal(await p.locator('#results [data-a="go:batch/'+bid+'"]').count(),1)
    console.log('Verified All shipments across three tracked orders, uploads, completed parcels and batches')
    await go('more')
    await a('bankSettings')
    assert.equal(await p.locator('[name=bank]').inputValue(),'Test Bank')
    await a('close')
    await a('quoteSettings')
    assert((await p.locator('[name=disclaimer]').inputValue()).length>10)
    await fill({validDays:5});await submit()
    assert.equal(await ev('accountSettings.validDays'),5)
    await a('import')
    assert(await p.locator('#importFile').isVisible())
    await a('close')
    // A quote from before calculator snapshots and separate freight legs.
    await ev(`request('/api.php',{action:'shipping_sync',owner,rev:0,key:'quote:q_test',value:{
     id:'q_test',customer:'Archive',phone:'1234',reference:'OLD-101',total:420,itemsNad:200,shippingTotal:220,admin:20,
     totalWeight:1,createdAt:new Date().toISOString(),quoteType:'goods_delivery',items:[{name:'Blanket',quantity:1,totalWeight:1,totalItemCny:80}]
    }})`)
    await p.goto(url+'/#saved')
    await p.waitForURL('**/planner.php#orders/quotes')
    await wait()
    await p.setViewportSize({width:320,height:720})
    await a('doc:qq_test:Quote')
    await pdf('Quote','qq_test')
    await a('edit:qq_test:Quote')
    assert.equal(await p.locator('[name=name0]').inputValue(),'Blanket')
    await a('close')
    await a('doc:qq_test:Quote')
    await a('issue:qq_test:Quote');await submit()
    assert.equal(await ev('order("qq_test").original.total_cents'),42000)
    await a('doc:qq_test:Invoice')
    await pdf('Invoice','qq_test')
    await a('edit:qq_test:Invoice')
    await fill({customer:'Archive edited'})
    await a('rename:qq_test')
    assert.equal(await ev('order("qq_test").invoice.name'),'Archive edited')
    assert.equal(await ev('order("qq_test").original.total_cents'),42000)
    await a('edit:qq_test')
    await fill({china:100,nam:97})
    await submit()
    assert.equal(await ev('order("qq_test").original.total_cents'),42000)
    console.log('Verified historical quotes and invoices, recorded totals and document settings')
    // A pre-sync order without an invoice and an unrelated owner's record.
    fs.writeFileSync(path.join(app,'seed-order.php'),`<?php
require __DIR__.'/bootstrap.php';require __DIR__.'/tracking-store.php';
require_role('owner_admin');
foreach([1,2] as $who){
 $quote=['quoteType'=>'goods_delivery','items'=>[['name'=>'Travel case','quantity'=>2,'totalWeight'=>1.7,'source'=>'Warehouse A']]];
 mt_exec("INSERT INTO miv_shipping_orders(quote_reference,customer_name,phone,products_total,shipping_total,total_amount,total_weight,payment_plan,order_stage,quote_json,created_by) VALUES(?,?,?,200,75,275,1.7,'split','products_paid',?,?)",['ORDER-'.$who,'Past customer','55500'.$who,json_encode($quote),$who]);
 mt_exec("INSERT INTO miv_shipping_payments(order_id,component,amount,payment_method,paid_at,note) VALUES(?, 'products',200,'EFT','2026-01-05','Deposit')",[db()->lastInsertId()]);
}
mt_exec("INSERT INTO miv_shipping_orders(quote_reference,customer_name,phone,products_total,shipping_total,total_amount,total_weight,payment_plan,order_stage,quote_json,created_by) VALUES('OLD-101','Archive','1234',200,220,420,1,'split','products_paid',?,1)",[json_encode(['items'=>[['name'=>'Blanket','quantity'=>1,'totalWeight'=>1,'totalItemCny'=>80,'source'=>'Original supplier']]])]);
mt_exec("INSERT INTO miv_shipping_payments(order_id,component,amount,payment_method,paid_at,note) VALUES(?, 'products',200,'Bank transfer','2026-01-05','Part payment')",[db()->lastInsertId()]);
echo 'ok';`)
    assert.equal(await (await p.request.post(url+'/seed-order.php')).text(),'ok')
    await p.reload();await wait()
    assert.equal(await ev("db.orders.filter(x=>x.reference==='ORDER-1').length"),1)
    assert.equal(await ev("JSON.stringify(db).includes('555002')"),false)
    const oldId=await ev("db.orders.find(x=>x.reference==='ORDER-1').id")
    await go('orders')
    await p.locator('#search').fill('555001')
    await a('go:order/'+oldId)
    const savedText=await p.locator('#app').innerText()
    for(const t of ['Past customer','Travel case','1.7 kg','Warehouse A','Goods now','EFT','N$ 75.00'])assert(savedText.includes(t),t)
    assert.equal(await ev('balance(order(key))'),7500)
    assert.equal(await p.locator('[data-a="issue:'+oldId+'"]').count(),0)
    assert(await ev('document.documentElement.scrollWidth<=innerWidth'))
    await go('order/'+archiveId)
    assert.equal(await ev('balance(order(key))'),0)
    assert.equal(await ev('order(key).payments.length'),1)
    const detailText=await p.locator('#app').innerText()
    for(const t of ['Customer Contact','11111','Counter 2','1 received · 1 assigned','Pay in full'])assert(detailText.includes(t),t)
    assert(await ev('document.documentElement.scrollWidth<=innerWidth'))
    await go('shipment/'+archiveInvoice)
    assert((await p.locator('.shipmentDetail').innerText()).includes('1 × Scarf'))
    assert((await p.locator('.shipmentDetail').textContent()).includes('Previous dispatch'))
    await go('shipment/'+uploadInvoice)
    assert.equal(await p.locator('.shipmentDetail a[href*="photo="]').count(),1)
    await go('order/qq_test')
    const linkedText=await p.locator('#app').innerText()
    for(const t of ['¥ 80.00','Original supplier','Bank transfer','Archive edited','Goods outstanding'])assert(linkedText.includes(t),t)
    assert.equal(await ev("db.orders.filter(x=>x.reference==='OLD-101').length"),1)
    assert.equal(await ev('balance(order(key))'),22000)
    console.log('Verified order history, owner isolation, allocations, contact edits and photo links')
    // Partial dispatch from the original tracking workflow, including an
    // unreceived item, a later parcel, and a failed backdate.
    await go('orders')
    await a('new')
    await fill({customer:'Partial Customer',phone:'12345',name0:'Lash box',weight0:.5,price0:50})
    await a('additem')
    await fill({name0:'Brush',qty0:3,weight0:.25,price0:30})
    await submit()
    const splitId=await ev('key')
    await a('issue:'+splitId);await fill({at:past});await submit()
    await a('pay:'+splitId);await fill({at:past+'T07:30'});await submit()
    const splitInvoice=await ev('order(key).original.id'),splitNumber=await ev('order(key).number')
    const splitState=()=>ev('order("'+splitId+'")')
    const splitParcel=(await splitState()).routes[0]
    const postSplit=async data=>p.request.post(url+'/shipments.php',{form:{csrf,invoice_id:splitInvoice,studio:1,...data}})
    assert.equal((await postSplit({action:'update',stage:'ordered',day:past,clock:'08:00',parcel_id:splitParcel.id,version:splitParcel.version})).status(),200)
    await p.reload();await wait()
    await go('shipment/'+splitInvoice)
    await p.setViewportSize({width:320,height:740})
    await a('milestone:'+splitId+':'+splitParcel.id)
    await p.locator('[name=stage]').selectOption('shipped')
    await fill({at:past+'T09:08',note:'Only three shipped'})
    await p.locator('[data-select-all]').click()
    await p.locator('.pickLine input[type=checkbox]').last().uncheck()
    await p.locator('.pickLine [type=number]').first().fill('2')
    assert((await p.locator('.dispatchPicker').innerText()).includes('2 shipping now · 2 not yet shipped'))
    await p.locator('.pickLine [type=number]').first().fill('3')
    const dispatchDate=p.locator('.pickLine input[type=date]:visible')
    assert.equal(await dispatchDate.count(),1)
    await dispatchDate.fill(past)
    assert(await p.locator('.dispatchPicker').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    assert((await p.locator('.dispatchPicker').innerText()).includes('3 shipping now · 1 not yet shipped'))
    const saved=(await splitState()).receiving
    const brush=saved.lines[0].key,lash=saved.lines[1].key
    const payload={action:'dispatch',revision:saved.dispatch.revision,parcel_id:splitParcel.id,day:past,clock:'07:50',['allocation['+brush+']']:3,['receipt['+brush+']']:past}
    assert.equal((await postSplit(payload)).status(),422)
    const afterError=(await (await p.request.get(url+'/planner-state.php')).json()).invoices[splitInvoice]
    assert.equal(afterError.received,0)
    assert.equal(afterError.routes[0].contents.length,0)
    await submit()
    await p.reload();await wait()
    const partialOrder=await splitState()
    assert.equal(partialOrder.receiving.dispatch.pending,1)
    assert.equal(partialOrder.receivedCount,3)
    assert.deepEqual(partialOrder.routes[0].times.shipped,[past,'09:08'])
    assert((await p.locator('#app').innerText()).includes('1 × Lash box'))
    assert.equal((await postSplit({...payload,clock:'10:30'})).status(),422)
    await p.goto(url+'/tracking')
    if(await p.getByText("Track another invoice").isVisible())await p.getByText("Track another invoice").click()
    await p.locator('[name=number]').fill(splitNumber)
    await p.locator('#mtLookupForm button').click()
    await p.waitForSelector('.mt-confirmed-timeline')
    const partialView=await p.locator('body').innerText()
    assert(partialView.includes('3 of 4 shipped · 1 not yet shipped')&&!partialView.includes('Only three shipped'))
    await go('shipment/'+splitInvoice)
    const later={action:'dispatch',parcel_id:'new',revision:partialOrder.receiving.dispatch.revision,day:yesterday,clock:'10:05',['allocation['+lash+']']:2,['receipt['+lash+']']:yesterday}
    assert.equal((await postSplit(later)).status(),422)
    assert.equal((await postSplit({action:'receive_item',line_key:lash,received_before:0,quantity:1,received_on:yesterday})).status(),200)
    await p.reload();await wait()
    await a('milestone:'+splitId+':new:shipped')
    assert.equal(await p.locator('.pickLine').count(),1)
    assert(await p.locator('.pickLine input[type=checkbox]').isChecked())
    await fill({at:yesterday+'T10:05'})
    assert.equal(await dispatchDate.count(),0)
    await submit()
    await p.reload();await wait()
    const finished=await splitState()
    assert.equal(finished.routes.length,2)
    assert.equal(finished.receivedCount,4)
    assert.equal(finished.receiving.dispatch.pending,0)
    assert.equal(finished.routes[1].contents[0].name,'Lash box')
    assert.deepEqual(finished.routes[0].times.shipped,[past,'09:08'])
    assert.deepEqual(finished.routes[1].times.shipped,[yesterday,'10:05'])
    assert.equal((await postSplit({...later,['allocation['+lash+']']:1})).status(),422)
    console.log('Verified partial dispatch, rollback, customer status and one-time follow-up shipment')
    // Older parcels can have a complete timeline but no line allocations.
    await go('orders')
    await a('new')
    await fill({customer:'Arrival example',phone:'55500',name0:'Case',weight0:.2,price0:12})
    for(const name0 of ['Watch','Pen','Kit']){
      await a('additem')
      await fill({name0,weight0:.3,price0:15})
    }
    await submit()
    const arrivalId=await ev('key')
    await a('issue:'+arrivalId);await fill({at:past});await submit()
    await a('pay:'+arrivalId);await fill({at:past+'T06:00'});await submit()
    const arrivalOrder=()=>ev('order("'+arrivalId+'")')
    const original=await arrivalOrder(),first=original.routes[0]
    const arrivalUrl='shipment/'+original.original.id
    const arrivalPost=data=>p.request.post(url+'/shipments.php',{form:{csrf,invoice_id:original.original.id,studio:1,parcel_id:first.id,...data}})
    const legDay=await ev('stamp(-3).slice(0,10)'),etaDay=await ev('stamp(3).slice(0,10)')
    assert.equal((await arrivalPost({action:'amend_history',version:first.version,current_stage:'transit_sa',verified:'yes',note:'Previous dispatch','milestone[ordered]':past,'milestone[shipped]':legDay,'milestone[transit_sa]':legDay})).status(),200)
    for(const l of original.receiving.lines){
      assert.equal((await arrivalPost({action:'receive_item',received_before:0,quantity:1,line_key:l.key,received_on:past})).status(),200)
    }
    assert.equal((await arrivalPost({action:'update',stage:'arrived_sa',version:first.version+1,day:yesterday,clock:'09:34'})).status(),200)
    await p.reload();await wait();await go(arrivalUrl)
    const unlinked=await arrivalOrder()
    assert.equal(unlinked.receiving.dispatch.pending,null)
    await a('contents:'+arrivalId+':'+first.id)
    assert.equal(await p.locator('.pickLine input:checked').count(),0)
    await p.locator('[data-select-all]').click()
    await p.locator('.pickLine input[type=checkbox]').last().uncheck()
    await p.locator('[name=verified]').check()
    assert(await p.locator('dialog').evaluate(x=>x.scrollWidth<=x.clientWidth+1))
    await submit()
    const linked=await arrivalOrder()
    assert.equal(linked.receiving.dispatch.pending,1)
    assert.deepEqual(linked.routes[0].times,unlinked.routes[0].times)
    assert.equal(linked.routes[0].contents.length,3)
    assert.equal((await arrivalPost({action:'confirm_contents',verified:'yes',note:'Retry',revision:linked.receiving.dispatch.revision,['allocation['+original.receiving.lines[3].key+']']:1})).status(),422)
    await a('plan:'+arrivalId+':new')
    await fill({ship_on:etaDay});await submit()
    await p.reload();await wait()
    const planned=await arrivalOrder(),nextParcel=planned.routes[1]
    assert.equal(planned.routes.length,2)
    assert.equal(planned.receiving.dispatch.pending,1)
    assert.equal(nextParcel.contents[0].name,'Case')
    assert.equal(nextParcel.ship_on,etaDay)
    assert(!nextParcel.times.shipped)
    assert((await p.locator('#app').innerText()).includes('Expected shipment'))
    assert(await ev('document.documentElement.scrollWidth<=innerWidth+1'))
    await go('shipments/pending')
    await p.locator('#search').fill('Arrival example')
    assert.equal(await p.locator('#results .shipCard').count(),1)
    assert((await p.locator('#results').innerText()).includes('Expected shipment'))
    const lookupArrival=async()=>{
      await p.goto(url+'/tracking')
      if(await p.getByText("Track another invoice").isVisible())await p.getByText("Track another invoice").click()
      await p.locator('[name=number]').fill(original.number)
      await p.locator('#mtLookupForm button').click()
      await p.waitForSelector('.mt-confirmed-timeline')
      return p.locator('body').innerText()
    }
    const publicText=await lookupArrival()
    assert((await p.locator('#parcel-2 header').innerText()).includes('Not yet shipped'))
    assert(!(await p.locator('#parcel-1').innerText()).includes('Expected dispatch'))
    assert(publicText.includes('Expected dispatch')&&publicText.includes('3 of 4 shipped')&&publicText.includes('09:34 CAT'))
    assert(!publicText.includes('Arrival example'))
    await go(arrivalUrl)
    await a('plan:'+arrivalId+':'+nextParcel.id)
    await fill({ship_on:yesterday});await submit()
    assert.equal((await arrivalOrder()).routes[1].ship_on,yesterday)
    await a('milestone:'+arrivalId+':'+nextParcel.id+':shipped')
    await fill({at:yesterday+'T10:30'});await submit()
    await lookupArrival()
    const parcels=await p.locator('.parcel-card').allInnerTexts()
    assert.equal(parcels.length,2)
    assert(parcels[0].includes('Arrived in South Africa')&&parcels[0].includes('Watch')&&!parcels[0].includes('Case'))
    assert(parcels[1].includes('Shipped from China')&&parcels[1].includes('Case')&&!/Arrived in South Africa|Watch|09:34 CAT/.test(parcels[1]))
    assert((await p.locator('.parcel-summary').innerText()).includes('No parcels are ready for collection yet.'))
    for(const width of [320,390,1280]){
      await p.setViewportSize({width,height:800})
      assert(await ev('document.documentElement.scrollWidth<=innerWidth'))
    }
    await p.setViewportSize({width:390,height:844})
    await p.locator('.parcel-jump').last().click()
    assert(p.url().endsWith('#parcel-2'))
    await go(arrivalUrl)
    await a('milestone:'+arrivalId+':'+nextParcel.id+':arrived_sa')
    await fill({at:yesterday+'T15:45'});await submit()
    const last=await arrivalOrder()
    assert.deepEqual(last.routes[1].times.arrived_sa,[yesterday,'15:45'])
    assert.deepEqual(last.routes[0].times,unlinked.routes[0].times)
    assert.equal(last.receivedCount,4)
    assert.equal(last.receiving.dispatch.pending,0)
    console.log('Verified legacy arrival contents, planned dispatch, customer ETA and separate parcel arrivals')
    // Remove a mistaken leap from South Africa to depot collection. The
    // effective history must survive reloads, estimates and later corrections.
    const saKey=arrivalId+':'+first.id
    await a('milestone:'+saKey)
    await p.locator('[name=stage]').selectOption('depot_collection')
    await fill({at:yesterday+'T16:07',note:'Mistaken depot jump'});await submit()
    const jump=(await arrivalOrder()).routes[0]
    assert.equal(jump.stage,'depot_collection')
    const retract={action:'retract_stage',milestone_key:'depot_collection',verified:'yes',target:'arrived_sa',reason:'Incorrect stage',version:jump.version}
    assert.equal((await arrivalPost({...retract,verified:'no'})).status(),422)
    await a('retract:'+saKey+':depot_collection')
    await fill({reason:'Incorrect stage'})
    await p.locator('[name=verified]').check();await submit()
    await p.reload();await wait()
    const correctedParcel=(await arrivalOrder()).routes[0]
    assert.deepEqual(correctedParcel.times,last.routes[0].times)
    assert.deepEqual(correctedParcel.contents,last.routes[0].contents)
    assert.equal(correctedParcel.stage,'arrived_sa')
    assert.equal((await arrivalPost(retract)).status(),422)
    assert(!(await p.locator('#app').innerText()).includes('Depot collection in progress'))
    await p.setViewportSize({width:320,height:740})
    for(const [stage,clock] of [['warehouse_sa','10:00'],['still_warehouse_sa','10:30'],['awaiting_collection_sa','11:00']]){
      await a('milestone:'+saKey+':'+stage)
      assert.equal(await p.locator('[name=pickup_eta]:visible').count(),stage==='awaiting_collection_sa'?1:0)
      await fill({at:yesterday+'T'+clock,...(stage==='awaiting_collection_sa'?{pickup_eta:etaDay+'T14:30'}:{})})
      await submit()
    }
    assert((await p.locator('#app').innerText()).includes('14:30'))
    assert(await ev('document.documentElement.scrollWidth<=innerWidth+1'))
    await a('pickupEta:'+saKey);await fill({pickup_eta:etaDay+'T15:10'});await submit()
    await go('shipments/pickup')
    assert.equal(await p.locator('#results .shipCard').count(),1)
    await go('warehouse/sa')
    assert((await p.locator('#results').innerText()).includes('15:10'))
    const waitingForPickup=await lookupArrival()
    for(const t of ['At warehouse','Still at warehouse','Awaiting collection','15:10 CAT'])assert(waitingForPickup.includes(t),t)
    for(const t of ['Depot collection in progress','Incorrect stage','Mistaken depot jump'])assert(!waitingForPickup.includes(t),t)
    await go(arrivalUrl)
    await a('milestone:'+saKey+':collected_sa')
    await fill({at:yesterday+'T12:30'});await submit()
    assert.equal((await arrivalOrder()).routes[0].pickupEta,null)
    assert(!(await lookupArrival()).includes('Estimated collection in South Africa'))
    await go(arrivalUrl)
    await a('retract:'+saKey+':collected_sa')
    await fill({reason:'Correction'});await p.locator('[name=verified]').check();await submit()
    const restored=await arrivalOrder()
    assert.equal(restored.routes[0].pickupEta,etaDay+'T15:10')
    assert.deepEqual(restored.routes[1],last.routes[1])
    await a('contents:'+saKey)
    assert.equal(await p.locator('.pickLine input:checked').count(),3)
    await p.locator('.pickLine input[type=checkbox]').first().uncheck()
    await fill({reason:'Incorrectly ticked'})
    await p.locator('[name=verified]').check();await submit()
    const fixedLines=await arrivalOrder()
    assert.equal(fixedLines.routes[0].contents.length,2)
    assert.equal(fixedLines.receiving.dispatch.pending,1)
    assert.equal(fixedLines.receivedCount,4)
    assert.deepEqual(fixedLines.routes[0].times,restored.routes[0].times)
    assert.equal(fixedLines.original.total_cents,restored.original.total_cents)
    assert.deepEqual(fixedLines.routes[1],last.routes[1])
    await a('milestone:'+saKey)
    await p.locator('[name=stage]').selectOption('ready')
    await fill({at:yesterday+'T16:30',note:'Confirmed pickup availability'});await submit()
    assert((await lookupArrival()).includes('Only Parcel 1 is ready for collection.'))
    assert(!(await p.locator('#parcel-2').innerText()).includes('arrange collection'))
    console.log('Verified status removal, independent SA warehouse steps, estimates, public history and stale writes')
    await go('more')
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
