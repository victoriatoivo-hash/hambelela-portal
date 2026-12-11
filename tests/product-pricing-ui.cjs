const fs=require('fs'),assert=require('assert/strict'),{execFileSync}=require('child_process'),{JSDOM}=require('jsdom'),crypto=require('crypto');
const html=execFileSync(process.env.PHP_BIN||'php',['-r',"function cw_csrf_token(){return 'test';} require 'shared/cost-workbook-retail-pricing.php';cw_render_product_pricing([]);"],{encoding:'utf8'});
const dom=new JSDOM('<main id="costWorkbook" data-page="product-pricing" data-year="2026" data-month="10"><button data-rp-add>Legacy Add</button>'+html+'</main>',{url:'https://portal.example/product-pricing.php',runScripts:'outside-only'});
const w=dom.window,d=w.document;w.crypto.randomUUID=()=>crypto.randomUUID();const errors=[];w.addEventListener('error',e=>errors.push(e.error||e.message));
// Disposable fixture amounts only. Never writes to the live portal.
const product={id:1,product_name:'Lemon Balm',short_code:'LB001',product_category:'Dried Herbs',costing_basis:'weight',supplier_references:'supplier-ref',landed_status:'complete'};
const sizes=[{id:1,label:'50g',measurement_type:'weight'},{id:2,label:'100g',measurement_type:'weight'},{id:3,label:'250g',measurement_type:'weight'}];
let rows=[],nextId=1,fail=false,hold=false,releaseSave;const entries=new Map(),calls=[];
function preview(body){const contents=!body.product_id||body.size_conversion_id===''?null:[null,20,40,100][Number(body.size_conversion_id)],pack=body.packaging_mode==='material'?(Number(body.packaging_material_id)===90?5:6):body.packaging_mode==='manual'?Number(body.packaging_manual_cost):body.packaging_mode==='none'&&body.packaging_confirmed?0:null,price=Number(body.selling_price_inc_vat)||null,rate=body.vat_treatment==='standard'?Number(body.vat_rate):0,ex=price==null||!body.vat_treatment?null:price/(1+rate/100),total=contents==null||pack==null?null:contents+pack,profit=ex==null||total==null?null:ex-total;return {...body,product_name:body.manual_name||product.product_name,short_code:body.manual_code||product.short_code,category:body.manual_category||product.product_category,basis:'weight',size_label:sizes.find(s=>String(s.id)===String(body.size_conversion_id))?.label,product_cost_per_unit:contents,packaging_cost_ex_vat:pack,total_cost_ex_vat:total,selling_price_ex_vat:ex,profit_per_unit:profit,markup_percent:profit==null?null:profit/total*100,margin_percent:profit==null?null:profit/ex*100,website_stock_quantity:null,website_price_inc_vat:null,website_status:'Not Linked',source_token:'source-'+body.size_conversion_id,issues:[],status:profit==null?'Not Started':'Pricing Complete'};}
w.fetch=async(url,opt={})=>{const action=new URL(url,w.location.href).searchParams.get('action'),body=opt.body?JSON.parse(opt.body):null;const summaryOnly=new URL(url,w.location.href).searchParams.get("summary_only")==="1";calls.push({action,body,summaryOnly});if(action==='autosave'&&hold){hold=false;await new Promise(resolve=>releaseSave=resolve)}let value;
if(action==='bootstrap')value={rows:structuredClone(rows),sheet_entries:[...entries.values()],summary:{rows:rows.length,priced:rows.length,attention:0,coverage:{}},products:[product],sizes,website:[],setups:[],materials:[{id:91,item_name:'Fixture alternative',cost_ex_vat:6},{id:90,item_name:'Fixture bottle and cap',cost_ex_vat:5,supplier_name:'Fixture supplier',supplier_sku:'FIX90'}],settings:{retail_vat_rate:15}};
else if(action==='preview')value={row:preview(body)};
else if(action==='history')value={versions:[]};else if(action==='sheet-history')value={events:[]};
else if(action==='autosave'){const payload=body.body,prior=entries.get(body.row_key);if(payload.selling_price_inc_vat==='-5')return {ok:false,status:400,json:async()=>({ok:false,message:'Price must be positive'})};if(fail)value={ok:false,message:'Concurrent update'};else if(prior?.mutation===body.mutation_id)value=prior;else{let row=preview(payload),savedBody={...payload},state='draft';if(payload.vat_treatment&&row.total_cost_ex_vat!=null&&Number(payload.selling_price_inc_vat)>0){const id=Number(payload.id)||nextId++;savedBody={...payload,id,version:Number(payload.version||0)+1};row={...preview(savedBody),saved:true};rows=rows.filter(r=>r.id!==id);rows.push(row);state='priced'}value={ok:true,row_key:body.row_key,revision:(prior?.revision||0)+1,body:savedBody,row,state,note:state==='draft'?'Draft saved':'',mutation:body.mutation_id};if(body.archive)entries.delete(body.row_key);else entries.set(body.row_key,value)}}
else throw Error('Unexpected action '+action);
return{ok:value.ok!==false,json:async()=>value};};
w.eval(fs.readFileSync('assets/js/retail-pricing.js','utf8'));
const one=(s,c=d)=>{const el=c.querySelector(s);assert.ok(el,'Missing '+s);return el},click=(s,c)=>one(s,c).click(),flush=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));},saves=()=>calls.filter(c=>c.action==='autosave').length;
function fill(s,v,type='input',c=d){const el=one(s,c);el.value=v;el.dispatchEvent(new w.Event(type,{bubbles:true}));}
function key(el,k){el.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));}
function submit(){one('.pp-cell-popover').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}
async function makeRow(size){click('[data-rp-root] [data-rp-add]');fill('.rp-sheet__popover-search','LB001');click('[data-pid="1"]');await flush();const tr=d.querySelector('[data-row]:last-child');assert.equal(one('[data-code]',tr).textContent,'LB001');assert.equal(one('[data-category]',tr).textContent,'Dried Herbs');click('[data-size-cell]',tr);click('[data-size="'+size+'"]');await flush();fill('[data-packaging]','manual','change',tr);await flush();fill('[data-pack-manual-inline]','3','input',tr);await new Promise(r=>setTimeout(r,300));await flush();one('[data-pack-confirm-inline]',tr).checked=true;one('[data-pack-confirm-inline]',tr).dispatchEvent(new w.Event('change',{bubbles:true}));await flush();assert.equal(d.querySelector('.pp-cell-popover'),null,'Packaging stays inline');assert.equal(one('[data-vat]',tr).textContent,'15% VAT');assert.equal(one('[data-vat]',tr).tagName,'SPAN','VAT needs no confirmation');fill('[data-field="selling_price_inc_vat"]','230','input',tr);assert.equal(one('[data-rp-drawer]').getAttribute('aria-hidden'),'true');return tr;}
(async()=>{
await flush();assert.equal(d.querySelectorAll('[data-rp-add]').length,2,'Only table creation controls');
const headings=[...d.querySelectorAll('.rp-sheet__table th')];assert.equal(headings.length,20);assert.equal(d.querySelectorAll('.rp-sheet__table col').length,20);assert.equal(headings.filter(h=>h.textContent==='Gross Profit %').length,1);assert.ok(!headings.some(h=>/Markup|Gross Margin/.test(h.textContent)));
const profitHelp=headings.find(h=>h.textContent==='Gross Profit %').querySelector('button'),tooltip=one('#rp-column-help');
profitHelp.dispatchEvent(new w.MouseEvent('mouseenter'));assert.equal(tooltip.hidden,false);assert.match(tooltip.textContent,/price excluding VAT/);assert.equal(profitHelp.getAttribute('aria-describedby'),tooltip.id);
key(profitHelp,'Escape');assert.equal(tooltip.hidden,true);assert.equal(profitHelp.hasAttribute('aria-describedby'),false);
profitHelp.focus();assert.equal(tooltip.hidden,false);profitHelp.blur();await new Promise(r=>setTimeout(r,180));assert.equal(tooltip.hidden,true);
profitHelp.click();assert.equal(tooltip.hidden,false,'Tap opens explanation');d.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));assert.equal(tooltip.hidden,true,'Outside tap closes explanation');
assert.equal(headings[0].querySelector('[data-pack-select-page]').type,'checkbox');assert.equal(headings[0].textContent,'');assert.equal(headings[1].textContent,'Product Name');assert.equal(d.querySelector('.rp-sheet__table col').style.width,'34px');
for(const heading of headings.slice(1))assert.ok(heading.querySelector('[data-column-help]')?.dataset.columnHelp.length>20,'Every data heading has a short explanation');
for(const size of [1,2,3]){const before=saves(),tr=await makeRow(size);assert.equal(tr.children.length,20);assert.equal(saves(),before,'Draft typing and popovers do not save');assert.match(one('[data-value="selling_price_ex_vat"]',tr).textContent,/200.00/);await new Promise(r=>setTimeout(r,750));await flush();assert.equal(saves(),before+1);assert.equal(one('[data-row-save]',tr).hidden,true);assert.match(one('[data-save-state]',tr).textContent,/Saved/);}
assert.equal(rows.length,3);assert.ok(rows.every(r=>r.product_id===1&&!r.website_key));assert.deepEqual(rows.map(r=>String(r.size_conversion_id)),['1','2','3']);
for(const tr of d.querySelectorAll('[data-row]')){assert.equal(tr.children[0].className,'rp-sheet__selection-cell');assert.equal(tr.children[0].children.length,1);assert.ok(tr.children[0].querySelector('[data-pack-select]'));assert.equal(tr.children[1].className,'rp-sheet__product-cell');assert.ok(tr.children[1].querySelector('[data-product-identity]'));}
const packSaves=saves();fill('[data-pack-manual-inline]','4','input',d.querySelectorAll('[data-row]')[0]);await new Promise(r=>setTimeout(r,1050));await flush();assert.equal(saves(),packSaves+1,'Saved packaging edit autosaves');assert.equal(rows.find(r=>r.id===1).packaging_cost_ex_vat,4);
// Bulk packaging must require explicit confirmation and preserve unselected rows.
const bulkRows=[...d.querySelectorAll('[data-row]')];
for(const tr of bulkRows.slice(0,2))click('[data-pack-select]',tr);
assert.match(one('[data-pack-selected-count]').textContent,/2 selected/);
assert.equal(one('[data-pack-select-page]').indeterminate,true);
const beforeBulk=saves(),thirdBefore=structuredClone(rows.find(r=>r.id===3));
fill('[data-packaging]','material-90','change',bulkRows[0]);await flush();assert.ok(d.querySelector('[data-bulk-pack-dialog]'));assert.equal(saves(),beforeBulk,'Selecting packaging only opens confirmation');
click('[data-bulk-close]');assert.equal(saves(),beforeBulk,'Cancel does not change any saved row');
click('[data-pack-bulk-open]');fill('[data-bulk-packaging]','material-90','change');one('[data-bulk-pack-dialog] form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await flush();
assert.equal(saves(),beforeBulk+2,'One independent save per selected row');assert.equal(d.querySelector('[data-bulk-pack-dialog]'),null);
assert.ok(rows.filter(r=>[1,2].includes(r.id)).every(r=>Number(r.packaging_material_id)===90));assert.deepEqual(rows.find(r=>r.id===3),thirdBefore,'Unticked row preserved');assert.equal(one('[data-pack-bulk-bar]').hidden,true);assert.equal(d.querySelectorAll('[data-pack-select]').length,3,'Checkboxes survive autosave');
// Failed saves retain the selection and pending body; the error is never reported as saved.
click('[data-pack-select]',bulkRows[1]);click('[data-pack-bulk-open]');fill('[data-bulk-packaging]','material-91','change');fail=true;one('[data-bulk-pack-dialog] form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await flush();
assert.match(one('[data-bulk-pack-result]').textContent,/1 failed/);assert.equal(one('[data-pack-select]',bulkRows[1]).checked,true);assert.match(one('[data-save-state]',bulkRows[1]).textContent,/Save failed/);
click('[data-bulk-close]');fail=false;click('[data-actions]',bulkRows[1]);click('[data-action="retry"]');await flush();assert.equal(Number(rows.find(r=>r.id===2).packaging_material_id),91);click('[data-pack-selection-clear]');
const first=d.querySelectorAll('[data-row]')[0],second=d.querySelectorAll('[data-row]')[1],input=one('[data-field]',first),other=one('[data-field]',second),wrap=one('.retail-pricing__table-wrap');wrap.scrollLeft=580;wrap.scrollTop=40;
const before=saves();input.focus();assert.equal(saves(),before);fill('[data-field]','345','input',first);assert.equal(saves(),before);key(input,'Enter');await flush();assert.equal(saves(),before+1);assert.equal(one('[data-field]',first),input);assert.equal(one('[data-field]',second),other);assert.equal(wrap.scrollLeft,580);assert.equal(wrap.scrollTop,40);assert.equal(d.activeElement,input);
input.dispatchEvent(new w.Event('focusout',{bubbles:true}));await flush();assert.equal(saves(),before+1,'No unchanged save');fill('[data-field]','400','input',first);key(input,'Escape');assert.equal(input.value,'345');
fill('[data-field]','350','input',first);input.dispatchEvent(new w.Event('focusout',{bubbles:true}));await flush();assert.equal(saves(),before+2,'Blur/Tab commits');
click('[data-size-cell]',first);click('[data-size="2"]');await flush();assert.equal(d.activeElement,other);assert.equal(rows.length,3);assert.equal(d.querySelectorAll('[data-row]').length,3,'Existing size opens instead of duplicating');
click('[data-actions]',first);assert.equal(d.querySelectorAll('.rp-sheet__actions-menu').length,1);key(one('.rp-sheet__actions-menu button'),'Escape');assert.equal(d.querySelector('.rp-sheet__actions-menu'),null);click('[data-actions]',first);d.body.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));assert.equal(d.querySelector('.rp-sheet__actions-menu'),null);
fail=true;fill('[data-field]','220','input',second);key(other,'Enter');await flush();assert.match(one('[data-row-error]',second).title,/Concurrent/);assert.equal(other.value,'220');fail=false;click('[data-actions]',second);click('[data-action="retry"]');await flush();assert.equal(one('[data-row-error]',second).hidden,true);
click('[data-actions]',first);click('[data-action="size"]');await flush();assert.equal(one('[data-rp-drawer]').getAttribute('aria-hidden'),'true');assert.ok(d.querySelector('.rp-sheet__popover'));key(one('.rp-sheet__popover button'),'Escape');const draft=one('[data-row]:last-child');click('[data-cancel]',draft);assert.equal(d.querySelectorAll('[data-row]').length,3);
hold=true;fill('[data-field]','360','input',first);key(input,'Enter');await flush();assert.match(one('[data-save-state]',first).textContent,/Saving/);fill('[data-field]','370','input',first);releaseSave();await flush();assert.equal(input.value,'370','Older acknowledgement never replaces newer typing');assert.doesNotMatch(one('[data-save-state]',first).textContent,/^✓ Saved$/);await new Promise(r=>setTimeout(r,750));await flush();assert.equal(rows.find(r=>r.id===1).selling_price_inc_vat,'370');assert.match(one('[data-save-state]',first).textContent,/Saved/);
const reloadWarns=()=>{const event=new w.Event('beforeunload',{cancelable:true});w.dispatchEvent(event);return event.defaultPrevented;};
click('[data-rp-root] [data-rp-add]');key(one('.rp-sheet__popover-search'),'Escape');
assert.equal(reloadWarns(),false,'Opening an empty item does not guard reload');
assert.match(one('[data-rp-drafts]').textContent,/All changes saved/);
await new Promise(r=>setTimeout(r,750));await flush();
assert.equal(entries.size,3,'An untouched placeholder sends no autosave');
click('[data-save]',one('[data-row]:last-child'));await flush();
assert.equal(entries.size,4,'An explicitly saved blank draft is retained');assert.equal(rows.length,3);
click('[data-actions]',first);click('[data-action="history"]');await flush();
const editForm=one('[data-rp-form]'),drawerPrice=one('[name="selling_price_inc_vat"]',editForm),initialPrice=drawerPrice.value;
fill('[name="selling_price_inc_vat"]','401','input',editForm);
assert.equal(reloadWarns(),true,'A real drawer price edit guards reload');
assert.match(one('[data-rp-drafts]').textContent,/Unsaved changes in pricing details/);
fill('[name="selling_price_inc_vat"]',initialPrice,'input',editForm);
assert.equal(reloadWarns(),false,'Returning a drawer price to its initial value releases reload');
assert.match(one('[data-rp-drafts]').textContent,/All changes saved/);
click('[data-rp-close]');assert.equal(one('[data-rp-drawer]').getAttribute('aria-hidden'),'true');
const beforeEquivalent=saves();
fill('[data-field]','370.00','input',first);
assert.equal(reloadWarns(),false,'Equivalent numeric display values are clean');
input.dispatchEvent(new w.Event('focusout',{bubbles:true}));await flush();
assert.equal(saves(),beforeEquivalent,'Equivalent price does not create an extra revision');
fill('[data-field]','-5','input',second);key(other,'Enter');await flush();
assert.match(one('[data-rp-drafts]').textContent,/Lemon Balm.*Price must be positive/);
click('[data-link-supplier]',first);
assert.ok(one('.rp-cost-link-dialog'),'Matching preview is accessible while another row needs correction');
click('[data-link-close]');
fill('[data-field]','229','input',second);key(other,'Enter');await flush();
assert.equal(rows.find(r=>r.id===2).selling_price_inc_vat,'229','Corrected edit replaces a definitively rejected payload');
const refreshStart=calls.length;
fill('[data-field]','371','input',first);key(input,'Enter');await flush();
fill('[data-field]','230','input',second);key(other,'Enter');await flush();
await new Promise(r=>setTimeout(r,450));await flush();
const refreshes=calls.slice(refreshStart).filter(call=>call.action==='bootstrap');
assert.equal(refreshes.length,1,'Two saves share one totals refresh');
assert.equal(refreshes[0].summaryOnly,true,'Refreshing totals must not download all catalogue rows');

assert.match(one('[data-rp-drafts]').textContent,/All changes saved/);
fail=true;fill('[data-field]','231','input',second);await new Promise(r=>setTimeout(r,750));await flush();assert.ok(w.localStorage.length>0,'Failed edit retained for recovery');assert.match(one('[data-save-state]',second).textContent,/Save failed/);
const restored=new JSDOM('<main id="costWorkbook" data-page="product-pricing" data-year="2026" data-month="10">'+html+'</main>',{url:'https://portal.example/product-pricing.php',runScripts:'outside-only'});restored.window.crypto.randomUUID=()=>crypto.randomUUID();restored.window.fetch=w.fetch;for(let i=0;i<w.localStorage.length;i++){const k=w.localStorage.key(i);restored.window.localStorage.setItem(k,w.localStorage.getItem(k))}fail=false;restored.window.eval(fs.readFileSync('assets/js/retail-pricing.js','utf8'));await flush();await new Promise(r=>setTimeout(r,750));await flush();assert.equal(rows.find(r=>r.id===2).selling_price_inc_vat,'231','Refresh recovers and retries failed edit');assert.equal(restored.window.document.querySelectorAll('[data-row]').length,4,'Saved and incomplete rows reload');restored.window.close();
click('[data-actions]',first);click('[data-action="history"]');await flush();assert.equal(one('[data-rp-drawer]').getAttribute('aria-hidden'),'false');assert.ok(calls.some(c=>c.action==='history'));assert.deepEqual(errors,[]);
click('[data-rp-close]');click('[data-rp-root] [data-rp-add]');fill('[data-manual="manual_name"]','Manual catalogue fixture');fill('[data-manual="manual_code"]','MCF01');fill('[data-manual="manual_category"]','Fixture category');key(one('[data-manual="manual_name"]'),'Escape');const manualTr=one('[data-row]:last-child');fill('[data-field]','99','input',manualTr);await new Promise(r=>setTimeout(r,750));await flush();assert.match(one('[data-product-cell]',manualTr).textContent,/Manual catalogue fixture/);assert.ok([...entries.values()].some(e=>e.body.manual_name==='Manual catalogue fixture'&&!e.body.website_key),'Manual product saved without website or supplier');assert.ok(calls.every(c=>!['publish','woo-update'].includes(c.action)));
console.log('Pricing autosave: debounce, manual products, inline packaging, partial drafts, reload/recovery, in-flight newer edits, independent rows, duplicates, stable DOM/scroll and history PASS');w.close();
})().catch(e=>{console.error(e);process.exit(1)});
