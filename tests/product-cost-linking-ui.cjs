const fs=require('fs'),assert=require('assert/strict'),{execFileSync}=require('child_process'),{JSDOM}=require('jsdom'),crypto=require('crypto');
const html=execFileSync(process.env.PHP_BIN||'php',['-r',"function cw_csrf_token(){return 'test';} require 'shared/cost-workbook-retail-pricing.php';cw_render_product_pricing([]);"],{encoding:'utf8'});
const dom=new JSDOM('<main id="costWorkbook" data-page="product-pricing">'+html+'</main>',{url:'https://portal.example/product-pricing.php',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
const fixtureObservers=[],FixtureObserver=w.MutationObserver;w.MutationObserver=class extends FixtureObserver{constructor(callback){super(callback);fixtureObservers.push(this)}};
w.HTMLElement.prototype.scrollIntoView=()=>{};
w.crypto.randomUUID=()=>crypto.randomUUID();const errors=[],calls=[];w.addEventListener('error',e=>errors.push(e.error||e.message));
const product={id:1,product_name:'Beeswax Origin Italy',short_code:'BOI001',product_category:'Waxes',supplier_name:'Fixture Supplier',costing_basis:'weight',base_unit:'kg',landed_cost_id:1,landed_status:'complete',landed_cost_per_base:200};
const website=[{product_id:100,variation_id:250,product_name:'Beeswax White',variation_name:'250g',sku:'BW-250',active_price_inc_vat:155},{product_id:100,variation_id:500,product_name:'Beeswax White',variation_name:'500g',sku:'BW-500',active_price_inc_vat:293}];
const sizes=[{id:1,label:'250g',measurement_type:'weight',base_value:.25,base_unit:'kg'},{id:2,label:'500g',measurement_type:'weight',base_value:.5,base_unit:'kg'}];
let linked=false,fail=false,includeArchivedFixture=false,responseFault=null;
function rows(){return website.map((s,i)=>({client_key:'website-'+s.product_id+'-'+s.variation_id,id:0,product_id:linked?1:0,website_origin:true,product_name:s.product_name,category:'Waxes',short_code:linked?'BOI001':'',size_conversion_id:i+1,size_label:s.variation_name,website_key:s.product_id+':'+s.variation_id,website_status:'Linked',selling_price_inc_vat:s.active_price_inc_vat,product_cost_per_unit:linked?200*sizes[i].base_value:null,packaging_cost_ex_vat:null,issues:[],status:'Incomplete',basis:'weight'}));}
let isolation=false,releasePreview=null,delayPreview=false,matchedBeaker=false,coneWasEdited=false;
const cone={id:21,saved:true,product_id:21,product_name:'Supreme Cone',size_label:'1 unit',size_conversion_id:0,selling_price_inc_vat:125,website_key:'210:0',issues:[]};
const beakerSite={product_id:220,variation_id:0,product_name:'GLASS BEAKER (1000 ML)',active_price_inc_vat:440};
const beaker={id:22,product_name:'1000 ml glass beaker',short_code:'1MG001',landed_cost_id:22};
const beakerRow={client_key:'beaker-site',product_id:0,website_key:'220:0',product_name:beakerSite.product_name,size_label:'1 unit',size_conversion_id:0,selling_price_inc_vat:440,issues:[]};
w.fetch=async(url,opt={})=>{const action=new URL(url,w.location.href).searchParams.get('action'),body=opt.body?JSON.parse(opt.body):null;calls.push({action,body});let value;
if(delayPreview&&action==='cost-link-preview'){delayPreview=false;await new Promise(resolve=>releasePreview=resolve);return {ok:false,json:async()=>({ok:false,message:'Old selection failed'})};}
if(isolation&&action==='autosave'){
 if(body.body.product_id===21)coneWasEdited=true;
 return {ok:false,status:400,json:async()=>({ok:false,message:'This row changed in another tab.'})};
}
if(isolation&&body?.website_product_id===220&&action.startsWith('cost-')){
 assert.equal(body.product_id,22);assert.equal(body.website_variation_id,'0');
 if(action==='cost-link-preview'||action==='cost-unlink-preview')value={...body,ok:true,token:'beaker-token',supplier_product:beaker.product_name,website_product:beakerSite.product_name,rows:[{website_key:'220:0',variation:'1 unit',contents_cost:136.8,working_price:440}]};
 else{assert.equal(body.token,'beaker-token');matchedBeaker=action==='cost-link-save';beaker.woo_product_id=matchedBeaker?220:null;value={ok:true,message:'Match updated'};}
 return {ok:true,json:async()=>value};
}
if(responseFault&&action===responseFault.action){const fault=responseFault;responseFault=null;return{ok:true,status:200,redirected:!!fault.login,url:fault.login?'https://portal.example/login.php?return=pricing':'',json:async()=>{if(fault.html)throw new SyntaxError('Unexpected token <');return fault.value}};}
if(action==='bootstrap'){const resultRows=rows(),first=resultRows[0];if(linked)resultRows.push({...first,client_key:'website-100-999',website_key:'100:999',size_conversion_id:null,size_label:'Custom size',product_cost_per_unit:null});value={rows:resultRows,sheet_entries:linked?[{row_key:'matching-draft-250',revision:2,row:first,body:{...first,website_origin:true,packaging_mode:'setup'},note:''}]:[],products:[product],website,sizes,setups:[],materials:[],settings:{retail_vat_rate:15}};}
else if(action==='cost-link-preview')value={...body,ok:true,token:'preview-token',supplier_product:product.product_name,short_code:product.short_code,website_product:website[0].product_name,cost_per_base:200,base_unit:'kg',rows:website.filter(s=>!Number(body.website_variation_id)||s.variation_id===Number(body.website_variation_id)).map(s=>({website_key:s.product_id+':'+s.variation_id,variation:s.variation_name,contents_cost:200*Number(s.variation_id)/1000,working_price:s.active_price_inc_vat,packaging_missing:true}))};
else if(action==='cost-link-save'){if(fail)value={ok:false,message:'The cost source changed. Preview again.'};else{linked=true;product.woo_product_id=100;value={ok:true,message:'Linked without website changes'};}}
else if(action==='cost-unlink-preview')value={...body,ok:true,token:'remove-token',supplier_product:product.product_name,website_product:website[0].product_name,rows:website.map(s=>({website_key:s.product_id+':'+s.variation_id,variation:s.variation_name,working_price:s.active_price_inc_vat}))};
else if(action==='cost-unlink-save'){linked=false;product.woo_product_id=null;value={ok:true,message:'Link removed, prices preserved'};}
else throw new Error('Unexpected write or action: '+action);
if(action==='bootstrap'&&includeArchivedFixture){const row={...rows()[0],client_key:'retired-supplier-draft',website_key:'',product_id:0,product_name:'Retired supplier placeholder'};value.sheet_entries.push({row_key:'retired-supplier-draft',revision:1,row,body:{product_id:0,size_conversion_id:'',website_key:'',selling_price_inc_vat:'',packaging_mode:'setup'}});}
if(isolation&&action==='bootstrap'){
 value.products.push(beaker);value.website=[...value.website,beakerSite];
 value.rows.push(cone,{...beakerRow,product_id:matchedBeaker?22:0});
 if(coneWasEdited)value.sheet_entries.push({row_key:'price-row-21',revision:2,row:{...cone,selling_price_inc_vat:135},body:{...cone,selling_price_inc_vat:135}});
}
return{ok:value.ok!==false,json:async()=>value};};
// This exact Git version matches the live shared script. It is a read-only
// dependency: the release must not replace its newer notification behaviour.
const portal=execFileSync('git',['show','2c758a0cb67a8c3bd2e4621ee9cbacaed5960f1b:assets/js/portal.js'],{encoding:'utf8'});
const selectCode=s=>s.slice(s.indexOf('function initialisePortalDatePickers'),s.indexOf("window.addEventListener('DOMContentLoaded'")).replace(/\r\n/g,'\n');
assert.equal(selectCode(portal),selectCode(fs.readFileSync('assets/js/portal.js','utf8')),'Shared dropdown implementation is identical to verified live revision');w.eval(portal.slice(0,portal.indexOf("window.addEventListener('DOMContentLoaded'")));
w.eval(fs.readFileSync('assets/js/cost-workbook-controls.js','utf8'));
w.eval(fs.readFileSync('assets/js/retail-pricing.js','utf8'));
const one=s=>{const e=d.querySelector(s);assert.ok(e,'Missing '+s);return e;},click=s=>one(s).click(),flush=async()=>{for(let i=0;i<6;i++)await new Promise(r=>setImmediate(r));},change=(s,v)=>{one(s).value=v;one(s).dispatchEvent(new w.Event('change',{bubbles:true}));},submit=()=>one('.rp-cost-link-dialog').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
(async()=>{
await flush();assert.match(one('[data-rp-matching]').textContent,/1 website \/ 1 supplier/);assert.match(one('[data-cost-flags]').textContent,/Website Linked.*Supplier Cost Missing.*Packaging Missing/);
// Viewing and cancelling an editor on a discovered row is not a pricing edit.
click('[data-website]');
click('.pp-cell-popover [data-pop-close]');
const leaving=new w.Event('beforeunload',{cancelable:true});
w.dispatchEvent(leaving);
assert.equal(leaving.defaultPrevented,false,'Viewing a catalogue row must not create pending changes');
assert.equal(w.localStorage.length,0,'No phantom draft should survive a reload');
click('[data-link-supplier]');assert.equal(one('[name="website_product_id"]').value,'100');assert.equal(one('[name="product_id"]').value,'','Suggestion never auto-selects');assert.ok(one('.rp-cost-link-dialog [type="submit"]').disabled);
await flush();assert.equal(d.querySelectorAll('.rp-cost-link-dialog .portal-custom-select-trigger').length,3,'All three selects use shared searchable controls');assert.equal(d.querySelector('[name="website_search"]'),null,'No separate legacy search input');
async function searchDropdown(name,query){one('[name="'+name+'"]').nextElementSibling.querySelector('button').click();await flush();const search=one('.portal-select-popup [data-cost-select-search]');search.value=query;search.dispatchEvent(new w.Event('input',{bubbles:true}));await flush();return [...d.querySelectorAll('.portal-select-popup [role="option"]')].filter(o=>!o.hidden&&!o.disabled);}
let matches=await searchDropdown('website_product_id','bw-250');assert.equal(matches.length,1,'Search finds first variation SKU, not only the last');assert.match(matches[0].textContent,/Beeswax White/);matches[0].click();await flush();assert.equal(one('[name="website_product_id"]').value,'100');
matches=await searchDropdown('product_id','fixture supplier');assert.equal(matches.length,1,'Supplier name searchable inside dropdown');assert.match(matches[0].textContent,/BOI001/);matches[0].click();await flush();assert.equal(one('[name="product_id"]').value,'1');
matches=await searchDropdown('product_id','no matching item');assert.equal(matches.length,0);assert.equal(one('[data-link-no-results]').hidden,false,'Empty search explains there are no matches');one('.portal-select-popup [data-cost-select-search]').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.ok(d.querySelector('.rp-cost-link-overlay'),'Escape closes dropdown, not parent form');assert.equal(one('.portal-select-popup').getAttribute('aria-hidden'),'true');
assert.ok(one('.rp-cost-link-confirm input').nextElementSibling.matches('span'),'Checkbox text has a separate aligned text container');
change('[name="product_id"]','1');change('[name="website_variation_id"]','0');assert.equal(calls.filter(c=>c.action==='cost-link-save').length,0);click('[data-link-preview]');await flush();assert.equal(d.querySelectorAll('[data-link-results] tbody tr').length,2);assert.match(one('[data-link-results]').textContent,/50.00.*155.00.*100.00.*293.00/);
// A malformed 200 response used to fall through to result.rows.map and leave a broken plan.
for(const fault of [{html:true},{login:true},{value:null},{value:[]},{value:{}},{value:{ok:true,token:'x'}},{value:{ok:true,token:'x',rows:[]}},{value:{ok:true,token:'x',rows:[null]}},{value:{ok:true,rows:[{}]}},{value:{ok:true,product_id:99,website_product_id:100,website_variation_id:0,token:'other',rows:[{website_key:'100:250'}]}},{value:{ok:true,product_id:1,website_product_id:100,website_variation_id:0,token:'other',rows:[{website_key:'123:250'}]}}]){
 responseFault={action:'cost-link-preview',...fault};click('[data-link-preview]');await flush();
 assert.match(one('[data-link-error]').textContent,/response|session|preview|request/i);assert.doesNotMatch(one('[data-link-error]').textContent,/reading 'map'/);
 assert.equal(one('[name="product_id"]').value,'1','Failed preview retains supplier selection');assert.equal(one('[data-link-results]').textContent,'');assert.ok(one('.rp-cost-link-dialog [type="submit"]').disabled);assert.equal(one('[data-link-preview]').disabled,false);
 one('[name="confirmed"]').checked=true;submit();await flush();assert.equal(calls.filter(c=>c.action==='cost-link-save').length,0,'Invalid response cannot authorise a save');
 click('[data-link-preview]');await flush();assert.equal(d.querySelectorAll('[data-link-results] tbody tr').length,2,'Retry recovers normally');
}
submit();await flush();assert.match(one('[data-link-error]').textContent,/same product and grade/);assert.equal(calls.filter(c=>c.action==='cost-link-save').length,0);
change('[name="product_id"]','');assert.ok(one('.rp-cost-link-dialog [type="submit"]').disabled);assert.equal(one('[data-link-results]').textContent,'');
change('[name="product_id"]','1');click('[data-link-preview]');await flush();one('[name="confirmed"]').checked=true;fail=true;submit();await flush();assert.match(one('[data-link-error]').textContent,/cost source changed/);assert.ok(one('.rp-cost-link-dialog [type="submit"]').disabled);assert.equal(one('[name="confirmed"]').checked,false);
fail=false;click('[data-link-preview]');await flush();one('[name="confirmed"]').checked=true;submit();submit();await flush();assert.equal(d.querySelector('.rp-cost-link-overlay'),null);assert.equal(calls.filter(c=>c.action==='cost-link-save').length,2,'One failed + one success, double-click suppressed');assert.equal(d.querySelectorAll('[data-row]').length,3,'Different website variation with unknown size remains visible after draft merge');assert.match(one('[data-cost-flags]').textContent,/Supplier Cost Linked/);assert.match(one('[data-rp-matching]').textContent,/0 website \/ 0 supplier/);
click('[data-rp-matching]');await searchDropdown('product_id','boi001');one('.rp-cost-link-overlay').click();assert.equal(d.querySelector('.rp-cost-link-overlay'),null,'Backdrop closes dialog');assert.equal(one('.portal-select-popup').getAttribute('aria-hidden'),'true','Closing dialog also dismisses its dropdown');
click('[data-link-supplier]');change('[name="website_variation_id"]','0');assert.equal(one('.rp-cost-link-removal').hidden,false);click('[data-unlink-preview]');await flush();assert.match(one('[data-link-results]').textContent,/Supplier Cost Missing/);assert.equal(one('.rp-cost-link-dialog [type="submit"]').textContent,'Confirm Removal');one('[name="confirmed"]').checked=true;submit();await flush();assert.match(one('[data-link-error]').textContent,/reason/);assert.equal(calls.filter(c=>c.action==='cost-unlink-save').length,0);
one('[name="unlink_reason"]').value='Wrong product grade';submit();submit();await flush();assert.equal(calls.filter(c=>c.action==='cost-unlink-save').length,1,'Repeated clicks remove once');assert.equal(one('[name="product_id"]').value,'','Correction opens chooser without guessing a new supplier');assert.equal(one('[name="website_product_id"]').value,'100');assert.equal(one('.rp-cost-link-removal').hidden,true);assert.match(one('[data-cost-flags]').textContent,/Supplier Cost Missing/);one('.rp-cost-link-overlay').click();
includeArchivedFixture=true;click('[data-rp-refresh]');await flush();assert.ok(d.querySelector('[data-row="retired-supplier-draft"]'),'Saved source draft is initially visible');
includeArchivedFixture=false;click('[data-rp-refresh]');await flush();assert.equal(d.querySelector('[data-row="retired-supplier-draft"]'),null,'Server-retired clean draft does not linger after refresh');
click('[data-link-supplier]');assert.equal(one('[name="website_variation_id"]').value,'250','Clicked row defaults to that variation only');change('[name="product_id"]','1');click('[data-link-preview]');await flush();assert.equal(d.querySelectorAll('[data-link-results] tbody tr').length,1,'Only selected variation previewed');assert.equal(calls.filter(c=>c.action==='cost-link-preview').at(-1).body.website_variation_id,'250');change('[name="website_variation_id"]','500');assert.ok(one('.rp-cost-link-dialog [type="submit"]').disabled,'Changing shape invalidates approval');click('[data-link-preview]');await flush();assert.match(one('[data-link-results]').textContent,/500g/);assert.doesNotMatch(one('[data-link-results]').textContent,/250g/);change('[name="website_variation_id"]','');click('[data-link-preview]');await flush();assert.match(one('[data-link-error]').textContent,/Choose a specific variation/);one('.rp-cost-link-overlay').click();
assert.deepEqual(errors,[]);assert.ok(calls.every(c=>['bootstrap','cost-link-preview','cost-link-save','cost-unlink-preview','cost-unlink-save'].includes(c.action)),'Matching performs no price save or sync');
isolation=true;click('[data-rp-refresh]');await flush();
async function editPrice(selector,amount){
 const input=one(selector+' [data-field]');input.value=amount;
 input.dispatchEvent(new w.Event('input',{bubbles:true}));input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
 await flush();
}
await editPrice('[data-row="id-21"]','398');
assert.match(one('[data-rp-drafts]').textContent,/Save failed for Supreme Cone/);
click('[data-row="beaker-site"] [data-link-supplier]');change('[name="product_id"]','22');
delayPreview=true;click('[data-link-preview]');change('[name="website_product_id"]','100');releasePreview();await flush();
assert.equal(one('[data-link-error]').textContent,'','An obsolete preview error cannot appear on the next product');
change('[name="website_product_id"]','220');click('[data-link-preview]');await flush();
assert.match(one('[data-link-results]').textContent,/glass beaker.*440.00/i);
one('[name="confirmed"]').checked=true;submit();await flush();
assert.equal(matchedBeaker,true,'An unrelated row conflict does not block confirming the beaker');
assert.equal(one('[data-row="id-21"] [data-field]').value,'398','Refresh retains the conflicting local edit on its original row');
assert.match(one('[data-rp-drafts]').textContent,/Supreme Cone/);
assert.ok(w.localStorage.length>0);
click('[data-row="beaker-site"] [data-link-supplier]');click('[data-unlink-preview]');await flush();
one('[name="unlink_reason"]').value='Fixture correction';one('[name="confirmed"]').checked=true;submit();await flush();assert.equal(matchedBeaker,false,'Correction also ignores unrelated edits');
click('[data-link-close]');await editPrice('[data-row="beaker-site"]','445');
click('[data-row="beaker-site"] [data-link-supplier]');change('[name="product_id"]','22');click('[data-link-preview]');await flush();one('[name="confirmed"]').checked=true;submit();await flush();
assert.match(one('[data-link-error]').textContent,/GLASS BEAKER/);assert.doesNotMatch(one('[data-link-error]').textContent,/Supreme Cone/);assert.equal(matchedBeaker,false,'Pending target row blocks the match');
click('[data-link-close]');click('[data-row="id-21"] [data-actions]');click('[data-action="latest"]');await flush();
assert.equal(one('[data-row="price-row-21"] [data-field]').value,'135','Explicitly discarding a rejected edit restores the latest server value');
assert.equal(one('[data-row="beaker-site"] [data-field]').value,'445','Resolving one row retains the other edit');
assert.deepEqual(errors,[]);console.log('Matching UI: explicit choices, preview, confirmation, stale errors, duplicate clicks, audited removal, retired draft refresh and no website writes PASS');fixtureObservers.forEach(observer=>observer.disconnect());dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1;});
