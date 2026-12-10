const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{const browser=await chromium.launch();try{
 const src=p=>fs.readFileSync('standalone/miv/'+p,'utf8');
 const html=src('index.php').replace(/<\?(?:php|=)[\s\S]*?\?>/g,'').replace(/<script[\s\S]*?<\/script>/g,'').replace(/<link[^>]*>/g,'');
 for(const width of [320,375,390,430,768,1280]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:width<=430,hasTouch:width<=430});
 await page.route('**/*',r=>r.abort());await page.setContent(html);
 await page.addStyleTag({content:src('assets/css/miv-shipping.css')});await page.addStyleTag({content:src('assets/css/miv-tracking.css')});
 await page.evaluate(()=>{window.fetch=async()=>({ok:true,json:async()=>({ok:true,orders:[],payments:[]})})});
 await page.addScriptTag({content:src('assets/js/miv-shipping.js')});
 await page.locator('[data-tab="budgets"]').click();
 const shortcut=page.locator('.miv-track-shortcut'),tab=page.locator('.miv-tracking-tab');
 assert(await shortcut.isVisible());assert.equal(await shortcut.getAttribute('href'),'/shipments.php');assert(await tab.isVisible());
 const b=await shortcut.boundingBox();assert(b&&b.x>=0&&b.x+b.width<=width+1&&b.height>=40,'Header shortcut must fit '+width);
 await tab.scrollIntoViewIfNeeded();const a=await tab.boundingBox();assert(a&&a.x>=-1&&a.x+a.width<=width+1,'Tracking navigation must be reachable '+width);
 await page.locator('[data-tab="invoices"]').click();assert(await shortcut.isVisible());assert(await tab.isVisible());
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No page overflow '+width);
 console.log('PASS: visible tracking shortcut and navigation at '+width+'px');await page.close();
 }
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
