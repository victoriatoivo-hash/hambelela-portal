(()=>{'use strict';
const root=document.querySelector('[data-rp-root]');if(!root)return;const mode=root.dataset.mode,api=root.dataset.api,csrf=root.dataset.csrf,$=(s,c=document)=>c.querySelector(s),$$=(s,c=document)=>[...c.querySelectorAll(s)],num=v=>Number(v)||0,esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])),money=v=>'N$ '+num(v).toLocaleString('en-NA',{minimumFractionDigits:2,maximumFractionDigits:2}),percent=v=>num(v).toFixed(1)+'%';
let data={rows:[],products:[],sizes:[],setups:[],materials:[],website:[],settings:{}},active=null;
const toast=(message,error=false)=>{const el=$('[data-rp-toast]');if(!el)return;el.textContent=message;el.classList.toggle('is-error',error);el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,3500)};
async function request(action,options={}){
 const query=options.query||'';
 const response=await fetch(`${api}?action=${encodeURIComponent(action)}${query}`,{method:options.method||'GET',credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json','X-CW-CSRF':csrf},body:options.body?JSON.stringify(options.body):undefined});
 // Login redirects and hosting verification pages can return HTTP 200 without API data.
 // Never treat those responses as a successful preview or save, or retry writes automatically.
 if(response.status===401||(response.redirected&&/\/login\.php(?:[?#]|$)/i.test(response.url||'')))throw new Error('Your session has expired. Sign in again, then retry. Your selections have been kept.');
 let result;
 try{result=await response.json()}catch(e){throw new Error('The portal did not return a valid response. Please retry; if this continues, reload the page and sign in again. No success has been confirmed.')}
 if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('The portal returned an incomplete response. Please retry. No success has been confirmed.');
 if(!response.ok||result.ok===false){
  const error=new Error(result.message||`Request failed (${response.status}).`);
  error.autosaveRejected=action==='autosave'&&response.status===400&&result.ok===false;
  throw error;
 }
 if(action==='autosave'&&(result.ok!==true||result.row_key!==options.body.row_key||result.revision!==Number(options.body.revision)+1||!result.body||typeof result.body!=='object'||Array.isArray(result.body)||!result.row||typeof result.row!=='object'||Array.isArray(result.row)))throw new Error('The workbook did not confirm this save. Your edit is retained for retry.');
 if(/^cost-(?:un)?link-/.test(action)&&result.ok!==true)throw new Error('The portal did not confirm this matching request. Please retry.');
 if(/^cost-(?:un)?link-preview$/.test(action)&&(!Array.isArray(result.rows)||!result.rows.length||result.rows.some(row=>!row||typeof row!=='object'||Array.isArray(row))||typeof result.token!=='string'||!result.token.trim()))throw new Error('The matching preview was incomplete. Please retry Preview Selected Match. No link has been saved.');
 if(/^cost-(?:un)?link-preview$/.test(action)){
  const selection=options.body;
  const sameSelection=['product_id','website_product_id','website_variation_id'].every(k=>String(result[k])===String(selection[k]));
  const sameSizes=result.rows.every(row=>{
   const [parent,variation]=String(row.website_key||'').split(':');
   return parent===String(selection.website_product_id)&&/^\d+$/.test(variation)&&(!Number(selection.website_variation_id)||variation===String(selection.website_variation_id));
  });
  if(!sameSelection||!sameSizes)throw Error('The preview does not match the selected product and size. Preview the match again.');
 }
 return result;
}
const themeSelects=node=>{if(!(node instanceof Element))return;const selects=[...(node.matches('select')?[node]:[]),...node.querySelectorAll('select')];selects.filter(select=>!select.matches('[data-custom-select-ready]')).forEach(select=>{select.dataset.portalCustomSelect='';select.dataset.portalSelectVariant=select.matches('[data-packaging]')?'cost-packaging':mode==='pricing'?'cost-olive':'input-vat'});window.PortalCustomSelect?.initialise(node.matches('select')?(node.parentElement||root):node)};
// Initialise our forms/editors explicitly, not every row/option or shared popup mutation.
themeSelects(root);
// One accessible, viewport-positioned help popup: never clipped by the scrolling table.
if(mode==='pricing'){
 const help=document.createElement('div');help.id='rp-column-help';help.className='rp-sheet__column-tooltip';help.setAttribute('role','tooltip');help.hidden=true;document.body.append(help);
 let anchor=null,hideTimer;
 const hide=()=>{clearTimeout(hideTimer);anchor?.removeAttribute('aria-describedby');anchor=null;help.hidden=true;};
 const show=button=>{clearTimeout(hideTimer);anchor?.removeAttribute('aria-describedby');anchor=button;help.textContent=button.dataset.columnHelp;help.hidden=false;button.setAttribute('aria-describedby',help.id);const r=button.getBoundingClientRect(),box=help.getBoundingClientRect();help.style.left=Math.max(8,Math.min(r.left,window.innerWidth-box.width-8))+'px';help.style.top=Math.max(8,r.bottom+8+box.height<=window.innerHeight?r.bottom+8:r.top-box.height-8)+'px';};
 const later=()=>{clearTimeout(hideTimer);hideTimer=setTimeout(hide,160);};
 $$('[data-column-help]',root).forEach(button=>{button.removeAttribute('title');button.addEventListener('mouseenter',()=>show(button));button.addEventListener('mouseleave',later);button.addEventListener('focus',()=>show(button));button.addEventListener('blur',later);button.addEventListener('click',()=>show(button));});
 help.addEventListener('mouseenter',()=>clearTimeout(hideTimer));help.addEventListener('mouseleave',later);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('[data-column-help]')&&!help.contains(e.target))hide();});
 window.addEventListener('resize',hide);document.addEventListener('scroll',hide,true);
}
function setMetric(key,value){const el=$(`[data-rp-metric="${key}"]`);if(!el)return;el.textContent=['average_margin','actual_margin','weighted_margin'].includes(key)?percent(value):['stock_value','actual_revenue','actual_profit','inventory_revenue','inventory_profit'].includes(key)?money(value):Number(value||0).toLocaleString('en-NA')}
function renderReport(report){Object.entries(report.summary||{}).forEach(([k,v])=>setMetric(k,v));const coverage=$('[data-rp-coverage]');coverage.innerHTML=`<div><span>Pricing rows</span><strong>${report.coverage.priced_rows} of ${report.coverage.pricing_rows}</strong></div><div><span>Website matches</span><strong>${report.coverage.website_matched}</strong></div><div><span>Matched sales lines</span><strong>${report.actual.matched_lines}</strong></div><div><span>Unmatched sales lines</span><strong>${report.actual.unmatched_lines}</strong></div><div><span>Website snapshot</span><strong>${report.coverage.last_sync?esc(report.coverage.last_sync):'Not synced'}</strong></div><div><span>Sales source</span><strong>${report.coverage.sales_available?'Imported WooCommerce sales':'No imported sales table'}</strong></div>`;$('[data-rp-category-rows]').innerHTML=report.categories.length?report.categories.map(r=>`<tr><td>${esc(r.category)}</td><td>${r.priced_sizes}</td><td>${num(r.stock).toLocaleString('en-NA')}</td><td>${money(r.revenue)}</td><td>${money(r.cost)}</td><td>${money(r.profit)}</td><td>${percent(r.margin)}</td></tr>`).join(''):'<tr><td colspan="7">Save product prices and website matches to build this report.</td></tr>';$('[data-rp-sales-rows]').innerHTML=report.sales.length?report.sales.map(r=>`<tr><td>${esc(r.product)}${r.matched?'':'<small>Pricing match required</small>'}</td><td>${num(r.quantity).toLocaleString('en-NA')}</td><td>${money(r.revenue)}</td><td>${r.cost==null?'—':money(r.cost)}</td><td>${r.profit==null?'—':money(r.profit)}</td><td>${r.margin==null?'—':percent(r.margin)}</td></tr>`).join(''):'<tr><td colspan="6">No imported sales lines are available for this period.</td></tr>'}
async function loadReport(){try{const shell=document.getElementById('costWorkbook'),report=await request('report',{query:`&year=${encodeURIComponent(shell.dataset.year)}&month=${encodeURIComponent(shell.dataset.month)}`});renderReport(report)}catch(x){toast(x.message,true)}}
async function syncWebsite(){const button=$('[data-rp-sync]');if(!button)return;button.disabled=true;button.textContent='Syncing website…';try{const start=await fetch(`cw-api.php?action=sync-start&year=${encodeURIComponent(document.getElementById('costWorkbook').dataset.year)}&month=${encodeURIComponent(document.getElementById('costWorkbook').dataset.month)}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CW-CSRF':csrf},body:'{}'}).then(r=>r.json());if(start.error)throw new Error(start.error);let done=false;while(!done){const response=await fetch(`cw-api.php?action=sync-batch&year=${encodeURIComponent(document.getElementById('costWorkbook').dataset.year)}&month=${encodeURIComponent(document.getElementById('costWorkbook').dataset.month)}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CW-CSRF':csrf},body:JSON.stringify({batch_id:start.batch_id})});const result=await response.json();if(!response.ok||result.error)throw new Error(result.error||'Website sync failed.');done=Boolean(result.done);button.textContent=done?'Website synced':`Syncing · ${result.sync?.processed_count||0} items`;}toast('Website products, variations, prices and quantities refreshed.');await loadPricing()}catch(x){toast(x.message,true)}finally{button.disabled=false;button.textContent='Sync Website Data'}}

const drafts=new Map(),localRows=new Map(),fmt=v=>v==null?'—':money(v),pct=v=>v==null?'Not Calculated':percent(v);
const selectedPackagingRows=new Set();let bulkPackagingBusy=false;
const key=r=>r.client_key||(r.id?'id-'+r.id:'new-'+r.product_id+'-'+(r.size_conversion_id??'none'));
const findRow=k=>data.rows.find(r=>key(r)===k)||localRows.get(k);
const allRows=()=>[...data.rows,...localRows.values()];
const form=$('[data-rp-form]'),drawer=$('[data-rp-drawer]');
let drawerDraft=null,drawerBaseline=null,returnFocus=null,searchTimer;
const pageSize=50,packagingOptionsCache=new Map(),categoryTextCache=new Map();let sheetPage=0;
const categoryText=value=>{const raw=String(value||'');if(!categoryTextCache.has(raw)){const text=document.createElement('textarea');text.innerHTML=raw.replace(/</g,'&lt;').replace(/>/g,'&gt;');categoryTextCache.set(raw,text.value.trim())}return categoryTextCache.get(raw)};
const categoryNames=value=>categoryText(value).split(',').map(v=>v.trim()).filter(Boolean);
const localDate=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Windhoek',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return p.year+'-'+p.month+'-'+p.day};
function sizesFor(pid){const p=data.products.find(p=>num(p.id)===num(pid));if(!p)return data.sizes;
 if(p.piece_item)return Object.values(p.piece_packs).map(pack=>({id:pack.size_id,label:pack.pieces+' × '+p.base_unit,measurement_type:'count'}));
 const sizes=data.sizes.filter(s=>s.measurement_type===p.costing_basis||(p.costing_basis==='ready_made'&&s.measurement_type==='count'));if(['count','ready_made'].includes(p.costing_basis)&&!sizes.some(s=>num(s.id)===0))sizes.unshift({id:0,label:'1 unit'});return sizes}
const options=(rows,value,label)=>rows.map(r=>'<option value="'+esc(value(r))+'">'+esc(label(r))+'</option>').join('');
const attributeLabel=value=>{try{const a=JSON.parse(value||'[]');return Array.isArray(a)?a.map(v=>[v.name,v.option].filter(Boolean).join(': ')).join(', '):''}catch{return String(value||'')}};
const websiteOptions=()=>'<option value="">Not matched</option>'+options(data.website,w=>w.product_id+':'+w.variation_id,w=>[w.product_name,w.variation_name,w.sku,attributeLabel(w.attributes),fmt(w.active_price_inc_vat)].filter(Boolean).join(' · '));
const autoVat=body=>({...body,vat_treatment:'standard',vat_rate:15});
const productOrder=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const currentRow=r=>drafts.get(key(r))?.row||r;
const productGroup=r=>categoryText(currentRow(r).product_name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase()||'\uffff'+key(r);
function sizeOrder(original){
 const r=currentRow(original),s=data.sizes.find(s=>String(s.id)===String(r.size_conversion_id)),basis=s?.measurement_type||r.basis;
 const rank={weight:0,volume:1,count:2,ready_made:2},base=s?.base_value??r.conversion_base_value;
 if(base!==''&&base!=null&&Number.isFinite(Number(base)))return [rank[basis]??3,Number(base)];
 const match=String(s?.label||r.size_label||'').trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|mg|ml|cl|l|litres?|liters?|units?|pcs?|pieces?)$/);
 if(match){const units={kg:[0,1],g:[0,.001],mg:[0,.000001],ml:[1,.001],cl:[1,.01],l:[1,1]},u=units[match[2]]||[/^lit/.test(match[2])?1:2,1];return [u[0],Number(match[1].replace(',','.'))*u[1]];}
 return [4,Infinity];
}
function comparePricingRows(a,b){const group=productOrder.compare(productGroup(a),productGroup(b));if(group)return group;const x=sizeOrder(a),y=sizeOrder(b);return x[0]-y[0]||(x[1]===y[1]?0:x[1]-y[1])||productOrder.compare(currentRow(a).size_label||'',currentRow(b).size_label||'')||productOrder.compare(key(a),key(b));}
function pricingPages(rows=filteredRows()){
 const pages=[],groups=[];for(const row of rows){const last=groups.at(-1);if(last&&productGroup(last[0])===productGroup(row))last.push(row);else groups.push([row]);}
 for(const group of groups){const last=pages.at(-1);if(last&&last.length+group.length<=pageSize)last.push(...group);else pages.push([...group]);}return pages.length?pages:[[]];
}
// Reorder existing nodes only after leaving a row; never interrupt typing or autosave.
function orderVisibleRows(){if(document.activeElement?.closest('[data-row]'))return;const body=$('[data-rp-rows]'),nodes=$$('[data-row]',body).sort((a,b)=>comparePricingRows(findRow(a.dataset.row),findRow(b.dataset.row)));nodes.forEach((node,i)=>{if(body.children[i]!==node)body.insertBefore(node,body.children[i]||null)});}
function bodyFor(r){const b=autoVat(r.sheet_body?{packaging_mode:r.packaging_mode||'setup',...r.sheet_body}:{website_origin:!!r.website_origin,manual_name:r.manual_name||'',manual_code:r.manual_code||'',manual_category:r.manual_category||'',manual_basis:r.manual_basis||'weight',id:r.id||0,version:r.version||0,product_id:r.product_id,size_conversion_id:r.size_conversion_id??'',packaging_setup_id:r.packaging_setup_id||0,packaging_material_id:r.packaging_material_id||0,packaging_mode:r.packaging_mode||'setup',packaging_manual_cost:r.packaging_manual_cost??'',packaging_confirmed:!!r.packaging_confirmed,website_key:r.website_key||'',selling_price_inc_vat:r.selling_price_inc_vat??'',vat_treatment:r.vat_treatment||'',vat_rate:r.vat_rate??data.settings.retail_vat_rate??15,effective_date:r.effective_date||localDate(),source_token:r.source_token,website_confirmed:!!r.saved&&!!r.website_key});if(r.website_price_defaulted&&b.selling_price_source!=='manual'&&(b.selling_price_inc_vat===''||b.selling_price_inc_vat==null)){b.selling_price_inc_vat=r.selling_price_inc_vat;b.selling_price_source='website'}if(r.website_size_defaulted&&(b.size_conversion_id===''||b.size_conversion_id==null))b.size_conversion_id=r.size_conversion_id;return b}
// Compare pricing values independently of the PHP field order and HTML input types.
const numericFields=new Set(['id','version','product_id','size_conversion_id','packaging_setup_id','packaging_material_id','packaging_manual_cost','selling_price_inc_vat','vat_rate']);
function fieldValue(name,value){
 if(value==null||value==='')return '';
 if(numericFields.has(name)){
  const text=String(value);
  if(/^-?\d+(?:\.\d+)?$/.test(text))return text.replace(/^(-?)0+(?=\d)/,'$1').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
 }
 return value;
}
function priceSignature(body){
 return JSON.stringify(Object.keys(body).filter(k=>body[k]!==undefined).sort().map(k=>[k,fieldValue(k,body[k])]));
}
function setWorkingPrice(body,value,original){
 body.selling_price_inc_vat=value;
 if(fieldValue('selling_price_inc_vat',value)!==fieldValue('selling_price_inc_vat',original.selling_price_inc_vat)){
  body.selling_price_source='manual';
 }else if(original.selling_price_source===undefined){
  delete body.selling_price_source;
 }else{
  body.selling_price_source=original.selling_price_source;
 }
}
function drawerHasChanges(){
 if(!drawerDraft||!drawerBaseline)return false;
 const fields=['product_id','size_conversion_id','packaging_mode','packaging_setup_id','packaging_material_id','packaging_manual_cost','packaging_confirmed','selling_price_inc_vat','effective_date','website_key','website_confirmed'];
 return fields.some(k=>fieldValue(k,drawerDraft.body[k])!==fieldValue(k,drawerBaseline[k]));
}
function draftFor(r){
 const k=key(r);
 if(!drafts.has(k)){
  const body=bodyFor(r);
  r.sheet_key=r.sheet_key||(r.id?'price-row-'+r.id:'sheet-'+crypto.randomUUID());
  drafts.set(k,{original:r,row:{...r},body,ack:priceSignature(body),sheetKey:r.sheet_key,serverRevision:r.sheet_revision||0,revision:0,busy:false,error:''});
 }
 return drafts.get(k);
}
const pendingPrefix='hambelela-pricing-pending-v1-'+(root.dataset.owner||'0')+'-';
function retainPending(d){
 const storageKey=pendingPrefix+d.sheetKey;
 try{
  if(!hasPendingEdit(d)){
   if(d.retained&&localStorage.getItem(storageKey)===d.retained)localStorage.removeItem(storageKey);
   d.retained=null;return;
  }
  d.retained=JSON.stringify({original:d.original,body:d.body,sheetKey:d.sheetKey,serverRevision:d.serverRevision,inflight:d.inflight||null});
  localStorage.setItem(storageKey,d.retained);
 }catch{d.storageWarning=true}
}
function queueSave(tr,d){if(!d)return;if(tr)d.element=tr;if(!hasPendingEdit(d)){retainPending(d);return}if(d.busy||d.error||d.pending)return;retainPending(d);clearTimeout(d.timer);d.timer=setTimeout(()=>commitRow(key(d.original)),650)}
function hasPendingEdit(d){return d.busy||d.inflight||priceSignature(d.body)!==d.ack}
function pendingCount(){return [...drafts.values()].filter(hasPendingEdit).length}
function pendingSaveMessage(pending){
 const d=pending.find(d=>d.error)||pending[0];
 if(!d)return '';
 const name=[d.row.product_name||d.body.manual_name||'New item',d.row.size_label].filter(Boolean).join(' · ');
 return d.error?`Save failed for ${name}: ${d.error} Open the row’s Actions to review the edit.`:`Waiting for ${name} to finish saving.`;
}
function calculateDraft(d){
 d.body=autoVat(d.body);
 const b=d.body,r=d.row,price=b.selling_price_inc_vat===''?null:Number(b.selling_price_inc_vat),vat=['zero','exempt'].includes(b.vat_treatment)?0:num(b.vat_rate);
 r.selling_price_inc_vat=Number.isFinite(price)?price:null;r.selling_price_ex_vat=r.selling_price_inc_vat==null||!['standard','zero','exempt'].includes(b.vat_treatment)?null:r.selling_price_inc_vat/(1+vat/100);
 const known=r.known_cost_ex_vat??r.total_cost_ex_vat;r.profit_per_unit=r.selling_price_ex_vat==null||known==null||(known<=0&&r.total_cost_ex_vat==null)?null:r.selling_price_ex_vat-known;
 r.markup_percent=r.profit_per_unit!=null&&known>0?r.profit_per_unit/known*100:null;
 r.margin_percent=r.profit_per_unit!=null&&r.selling_price_ex_vat>0?r.profit_per_unit/r.selling_price_ex_vat*100:null;
 if(r.supplier_link_removed&&!num(b.product_id))r.profit_per_unit=r.markup_percent=r.margin_percent=null;
 r.projected_profit=['standard','zero','exempt'].includes(b.vat_treatment)&&r.website_stock_quantity!=null&&r.website_price_inc_vat!=null&&r.total_cost_ex_vat!=null?r.website_stock_quantity*(r.website_price_inc_vat/(1+vat/100)-r.total_cost_ex_vat):null;
 r.website_price_differs=r.website_price_inc_vat!=null&&r.selling_price_inc_vat!=null&&Math.abs(r.website_price_inc_vat-r.selling_price_inc_vat)>.005;
 r.issues=(r.issues||[]).filter(v=>!['Confirm VAT Treatment','Selling Price Required','Low Margin','Loss-Making'].includes(v));if(!(r.selling_price_inc_vat>0))r.issues.push('Selling Price Required');if(r.profit_per_unit<0)r.issues.push('Loss-Making');else if(r.margin_percent!=null&&r.margin_percent<num(data.settings.retail_low_margin_threshold??20))r.issues.push('Low Margin');
 r.completion_status=(r.issues||[]).some(i=>/Review|Estimate/.test(i))?'Needs Review':r.total_cost_ex_vat!=null&&r.selling_price_ex_vat!=null&&r.selling_price_inc_vat>0?'Complete':'Incomplete';r.status=r.product_cost_per_unit==null?(b.size_conversion_id===''?'Not Started':'Costing Required'):r.packaging_cost_ex_vat==null?'Packaging Required':b.packaging_mode==='manual'&&!b.packaging_confirmed?'Packaging Estimate':!(r.selling_price_inc_vat>0)||r.selling_price_ex_vat==null?'Not Started':r.profit_per_unit<0?'Loss-Making':r.margin_percent<num(data.settings.retail_low_margin_threshold??20)?'Low Margin':'Pricing Complete';
}
function filteredRows(){const f=Object.fromEntries(new FormData($('[data-rp-filters]'))),q=(f.q||'').trim().toLowerCase();return allRows().filter(original=>{const r=drafts.get(key(original))?.row||original;return(!q||[r.product_name,r.short_code,categoryText(r.category),r.supplier,r.website_name,r.website_sku,r.size_label].join(' ').toLowerCase().includes(q))&&(!f.category||categoryNames(r.category).includes(f.category))&&(!f.supplier||f.supplier===r.supplier)&&(!f.basis||f.basis===r.basis)&&(!f.size||f.size===String(r.size_conversion_id))&&(!f.status||(r.completion_status||'Incomplete')===f.status)&&(!f.website||(f.website==='matched'?!!r.website_key:!r.website_key))&&(!f.margin||(r.margin_percent!=null&&(f.margin==='negative'?r.margin_percent<0:f.margin==='low'?r.margin_percent>=0&&r.margin_percent<20:r.margin_percent>=20)))}).sort(comparePricingRows)}
const fields=['product_cost_per_unit','total_cost_ex_vat','selling_price_ex_vat','profit_per_unit','margin_percent','website_price_inc_vat','website_stock_quantity','stock_cost','retail_value','projected_profit'];
function valueText(r,n){if(r.provisional&&['profit_per_unit','markup_percent','margin_percent'].includes(n)&&r[n]!=null)return (n==='profit_per_unit'?fmt(r[n]):pct(r[n]))+' · Provisional';if(n==='total_cost_ex_vat'&&r[n]==null&&r.known_cost_ex_vat!=null)return '— · Known '+fmt(r.known_cost_ex_vat);return ['markup_percent','margin_percent'].includes(n)?pct(r[n]):n==='website_stock_quantity'?(r[n]==null?'Unknown':Number(r[n]).toLocaleString('en-NA')):fmt(r[n])}
function rowHTML(original){
 const k=key(original),d=drafts.get(k),r=d?.row||original,b=d?.body||bodyFor(r);
 const cell=n=>'<td class="rp4-calculated" data-value="'+n+'"'+(n==='product_cost_per_unit'?' data-source-cell tabindex="0" role="button" title="Match supplier cost"':'')+'>'+valueText(r,n)+'</td>';
 const productIdentity=r.saved?'<strong class="rp4-product-name">'+esc(r.product_name)+'</strong>':'<button type="button" class="rp-sheet__select-trigger" data-product-cell>'+esc(r.product_name||'Search product…')+'</button>';
 const identity='<input type="checkbox" data-pack-select aria-label="Select '+esc(r.product_name||'new item')+' '+esc(r.size_label||'')+' for packaging" '+(selectedPackagingRows.has(k)?'checked':'')+'>';
 const size='<button type="button" class="rp-sheet__select-trigger" data-size-cell>'+esc(r.size_label||'Select Size')+'</button>';
 return '<tr data-row="'+esc(k)+'" class="'+(!original.saved?'rp-sheet__row--new ':'')+(d&&hasPendingEdit(d)?'has-unsaved-changes':'')+'"><td class="rp-sheet__selection-cell">'+identity+'</td><td class="rp-sheet__product-cell"><span data-product-identity>'+productIdentity+'</span></td><td data-code>'+esc(r.short_code||'—')+'</td><td data-category>'+esc(r.category||'—')+'</td><td>'+size+'</td>'+cell('product_cost_per_unit')+'<td data-pack-cell>'+packagingHTML(b,r)+'</td>'+cell('total_cost_ex_vat')+'<td class="rp-sheet__price"><input class="rp4-inline-input rp4-selling-price" data-field="selling_price_inc_vat" aria-label="Selling price for '+esc(r.product_name||'new item')+'" type="number" min=".01" step=".01" value="'+esc(b.selling_price_inc_vat)+'"><span data-vat title="15% VAT applied automatically to every product">15% VAT</span><small data-save-state role="status">'+(d&&hasPendingEdit(d)?'Unsaved':'')+'</small></td>'+fields.slice(2,5).map(cell).join('')+'<td><button type="button" class="rp4-inline-select pp-website-link" data-website title="'+esc(r.website_name||'Not linked')+'">'+esc(r.website_key?(r.website_sku||r.website_name||'Linked'):'Link Website (optional)')+'</button><small data-price-difference>'+ ('Website retail: '+fmt(r.website_price_inc_vat))+'</small></td>'+fields.slice(5).map(cell).join('')+'<td><span class="retail-pricing__status">'+esc(r.completion_status||'Incomplete')+'</span><small data-website-status>'+esc(r.website_link_status||'Not Linked')+'</small></td><td><button type="button" class="rp-sheet__actions-trigger" data-actions aria-haspopup="menu" aria-expanded="false">Actions ▾</button><span data-row-save '+(!original.saved?'':'hidden')+'><button type="button" data-save>Save Item</button><button type="button" data-cancel>Cancel</button></span><button type="button" data-row-error hidden aria-label="Save failed — Retry or Cancel"></button></td></tr>';
}
function packagingOptions(b){const k=JSON.stringify([b.product_id,b.size_conversion_id,b.manual_category,b.manual_name]);if(!packagingOptionsCache.has(k))packagingOptionsCache.set(k,'<option value="setup">Choose packaging setup</option>'+options(matchingSetups(b).filter(s=>s.complete),s=>'setup-'+s.id,s=>s.setup_name+' · '+fmt(s.cost_ex_vat))+'<optgroup label="Saved materials — one per finished item">'+options((data.materials||[]).filter(m=>m.cost_ex_vat!=null),m=>'material-'+m.id,m=>fmt(m.cost_ex_vat)+' · '+m.item_name+' · '+(m.supplier_name||'')+' · '+(m.supplier_sku||''))+'</optgroup><option value="manual">Manual cost (excl. VAT)</option><option value="none">No Packaging Required</option>');return packagingOptionsCache.get(k)}
function packagingHTML(b,r){return '<select class="pp-packaging-select" data-packaging aria-label="Packaging / Size">'+packagingOptions(b)+'</select><input data-pack-manual-inline aria-label="Manual packaging cost excluding VAT" type="number" min="0" step=".0001" value="'+esc(b.packaging_manual_cost??'')+'" '+(b.packaging_mode==='manual'?'':'hidden')+'><label data-pack-check '+(b.packaging_mode==='manual'?'':'hidden')+'><input type="checkbox" data-pack-confirm-inline '+(b.packaging_confirmed?'checked':'')+'> Confirm cost</label><small data-pack-summary>'+esc(r.packaging_setup||'Missing Packaging Cost')+'</small>'}
const renderedPackaging=new WeakMap();
function refreshPackaging(tr,d,initial=false){const b=d.body,select=$('[data-packaging]',tr),html=packagingOptions(b),previous=select.value;if(!initial&&renderedPackaging.get(select)!==html)select.innerHTML=html;renderedPackaging.set(select,html);const setupId=num(b.packaging_setup_id)||num(d.row.packaging_setup_id);select.value=b.packaging_mode==='material'?'material-'+b.packaging_material_id:b.packaging_mode==='setup'&&setupId?'setup-'+setupId:b.packaging_mode||'setup';
 // Initialise only visible rows; reuse the portal's searchable, viewport-positioned popup.
 themeSelects(select);if(previous!==select.value)select.dispatchEvent(new Event('change')); // Label sync only: never trigger another row save.
 const input=$('[data-pack-manual-inline]',tr);input.hidden=b.packaging_mode!=='manual';if(document.activeElement!==input)input.value=b.packaging_manual_cost??'';$('[data-pack-check]',tr).hidden=b.packaging_mode!=='manual';$('[data-pack-confirm-inline]',tr).checked=!!b.packaging_confirmed;$('[data-pack-summary]',tr).textContent=d.row.packaging_cost_ex_vat==null?'Missing Packaging Cost':fmt(d.row.packaging_cost_ex_vat);}
root.addEventListener('change',async e=>{const tr=e.target.closest('[data-row]');if(!tr||!e.target.matches('[data-packaging],[data-pack-confirm-inline]'))return;const d=draftFor(findRow(tr.dataset.row));if(e.target.matches('[data-packaging]')&&selectedPackagingRows.has(tr.dataset.row)&&selectedPackagingRows.size>1){const choice=e.target.value;refreshPackaging(tr,d);openBulkPackaging(choice);return}clearTimeout(d.timer);if(e.target.matches('[data-packaging]')){const value=e.target.value;d.body.packaging_mode=value.startsWith('setup')?'setup':value.startsWith('material-')?'material':value;d.body.packaging_material_id=value.startsWith('material-')?value.slice(9):0;d.body.packaging_setup_id=value.startsWith('setup-')?value.slice(6):0;d.body.packaging_confirmed=value==='none';}else d.body.packaging_confirmed=e.target.checked;retainPending(d);await preview(d);updateRow(tr,d);});
root.addEventListener('input',e=>{const tr=e.target.closest('[data-row]');if(!tr||!e.target.matches('[data-pack-manual-inline]'))return;const d=draftFor(findRow(tr.dataset.row));d.body.packaging_manual_cost=e.target.value;d.error='';retainPending(d);clearTimeout(d.previewTimer);clearTimeout(d.timer);d.pending=true;d.previewTimer=setTimeout(async()=>{await preview(d);updateRow(tr,d)},250);});
let summaryTimer,summaryBusy=false,summaryVersion=0;
function schedulePricingSummary(){
 summaryVersion++;clearTimeout(summaryTimer);
 summaryTimer=setTimeout(refreshPricingSummary,350);
}
async function refreshPricingSummary(){
 if(summaryBusy)return;
 summaryBusy=true;
 const version=summaryVersion,sheet=data;
 try{
  const latest=await request('bootstrap',{query:'&summary_only=1'});
  if(version===summaryVersion&&sheet===data){data.summary=latest.summary;data.last_sync=latest.last_sync;renderPricingSummary()}
 }catch{/* The next refresh retries totals. The row already has its save acknowledgement. */}
 finally{summaryBusy=false;if(version!==summaryVersion){clearTimeout(summaryTimer);summaryTimer=setTimeout(refreshPricingSummary,350)}}
}
function renderPricingSummary(){
 const summary=data.summary||{};Object.entries(summary).forEach(([k,v])=>{const el=$('[data-rp-metric="'+k+'"]');if(el)el.textContent=['inventory_cost','retail_value','projected_profit'].includes(k)?(summary.coverage?.[k]?fmt(v):'—'):num(v).toLocaleString('en-NA')});
 $('[data-rp-coverage-note]').textContent=(summary.missing_cost_coverage||0)+' linked rows excluded from confirmed cost valuation · Latest successful website sync: '+(data.last_sync||'Not synced')+' · Known valuation coverage (linked sizes): '+Object.entries(summary.coverage||{}).map(([k,v])=>k.replaceAll('_',' ')+' '+v+'/'+(summary.linked||0)).join(' · ');
}
function renderPricing(){
 closeCellEditor(false);renderPricingSummary();
 const rows=filteredRows(),pages=pricingPages(rows);sheetPage=Math.min(sheetPage,pages.length-1);const visible=pages[sheetPage],byKey=new Map(visible.map(r=>[key(r),r]));
 $('[data-rp-rows]').innerHTML=visible.length?visible.map(rowHTML).join(''):'<tr data-empty><td colspan="20">No matching sizes. Use Add New Item to start a pricing row.</td></tr>';
 $$('[data-row]',root).forEach(tr=>decorateCostLink(tr,drafts.get(tr.dataset.row)?.row||byKey.get(tr.dataset.row)));
 const matchButton=$('[data-rp-matching]');if(matchButton){const missing=new Set(allRows().filter(r=>r.website_key&&!num(r.product_id)).map(r=>r.website_key.split(':')[0]));const unlinked=data.products.filter(p=>p.landed_cost_id&&!num(p.woo_product_id));matchButton.textContent='Products Needing Matching · '+missing.size+' website / '+unlinked.length+' supplier';}
 $$('[data-row]',root).forEach(tr=>{const r=byKey.get(tr.dataset.row),d=drafts.get(tr.dataset.row);refreshPackaging(tr,d||{body:bodyFor(r),row:r},true);$('[data-category]',tr).textContent=categoryText((d?.row||r).category)||'—';if(d){d.element=tr;paintSaveState(tr,d)}else if(r.website_price_defaulted)$('[data-save-state]',tr).textContent='Website price';else if(r.sheet_revision)$('[data-save-state]',tr).textContent='✓ Saved'});draftCount();renderPackagingSelection();
}
function renderSaveSummary(){
 const pending=[...drafts.values()].filter(hasPendingEdit);
 const messages=[];
 if(pending.length){
  if(pending.every(d=>d.busy))messages.push('Saving pricing changes…');
  else messages.push(pending.length+' row'+(pending.length===1?'':'s')+' with unsaved changes · '+(pending.some(d=>d.error)?pendingSaveMessage(pending):'Autosave enabled'));
 }
 if(drawerHasChanges())messages.push('Unsaved changes in pricing details');
 $('[data-rp-drafts]').textContent=messages.join(' · ')||'All changes saved · Internal pricing sheet only';
}
function draftCount(){renderSaveSummary();const ordered=filteredRows(),total=ordered.length,pages=pricingPages(ordered);$('[data-rp-results]').textContent=total+' results';const pager=$('[data-rp-pagination]');if(pager){pager.hidden=pages.length<=1;$('[data-rp-page-label]').textContent='Page '+(sheetPage+1)+' of '+pages.length+' · Product sizes kept together';$('[data-rp-prev]').disabled=sheetPage===0;$('[data-rp-next]').disabled=sheetPage>=pages.length-1}}
function paintSaveState(tr,d){const dirty=priceSignature(d.body)!==d.ack;$('[data-save-state]',tr).textContent=d.busy?'Saving…':d.error?'Save failed · Retry':dirty?'Unsaved changes':(d.row.website_price_defaulted||d.original.website_price_defaulted)&&d.body.selling_price_source!=='manual'?'Website price':(d.serverRevision||d.original.saved?'✓ Saved':'');$('[data-save-state]',tr).title=d.note||'';$('[data-row-error]',tr).hidden=!d.error;$('[data-row-error]',tr).textContent=d.error?'Save failed · Retry':'';$('[data-row-error]',tr).title=d.error||'';tr.classList.toggle('has-unsaved-changes',dirty);if(d.note&&!dirty)$('.retail-pricing__status',tr).title=d.note+' · '+(d.row.issues||[]).join(' · ')}
function updateRow(tr,d){
 if(!d.sheetKey){d.original.sheet_key=d.original.sheet_key||'sheet-'+crypto.randomUUID();d.sheetKey=d.original.sheet_key;d.serverRevision=d.original.sheet_revision||0;d.ack=priceSignature(bodyFor(d.original));}
 calculateDraft(d);tr.classList.add('has-unsaved-changes');$('[data-row-save]',tr).hidden=true;
 fields.forEach(n=>{$('[data-value="'+n+'"]',tr).textContent=valueText(d.row,n)});$('.retail-pricing__status',tr).textContent=d.row.completion_status||'Incomplete';$('.retail-pricing__status',tr).title=(d.row.issues||[]).join(' · ');$('[data-price-difference]',tr).textContent='Website retail: '+fmt(d.row.website_price_inc_vat);
 decorateCostLink(tr,d.row);
 $('[data-row-error]',tr).textContent=d.error?'Error · Retry':'';$('[data-row-error]',tr).title=d.error||'';$('[data-row-error]',tr).hidden=!d.error;$('[data-save]',tr).disabled=!!d.pending||d.busy;refreshPackaging(tr,d);$('[data-save-state]',tr).textContent=d.busy?'Saving…':d.error?'Error':'Unsaved';
 $('[data-code]',tr).textContent=d.row.short_code||'—';$('[data-category]',tr).textContent=categoryText(d.row.category)||'—';$('[data-size-cell]',tr).textContent=d.row.size_label||'Select Size';const product=$('[data-product-cell]',tr);if(product)product.textContent=d.row.product_name||'Search product…';
 $('[data-website]',tr).textContent=d.body.website_key?(d.row.website_sku||d.row.website_name||'Linked'):'Link Website (optional)';$('[data-website-status]',tr).textContent=d.row.website_link_status||'Not Linked';
 paintSaveState(tr,d);queueSave(tr,d);draftCount();
}
async function preview(d){
 const generation=++d.revision;d.pending=true;d.error='';d.previewError='';
 try{const result=await request('preview',{method:'POST',body:d.body});if(generation!==d.revision)return;d.row={...d.row,...result.row};if(result.row.website_price_defaulted&&d.body.selling_price_source!=='manual'){d.body.selling_price_inc_vat=result.row.selling_price_inc_vat;d.body.selling_price_source='website'}if(result.row.website_size_defaulted&&(d.body.size_conversion_id===''||d.body.size_conversion_id==null))d.body.size_conversion_id=result.row.size_conversion_id;d.body.source_token=result.row.source_token;d.body.packaging_setup_id=result.row.packaging_setup_id;calculateDraft(d);}
 catch(e){if(generation===d.revision){d.previewError=e.message;d.row.issues=[e.message];d.row.completion_status='Needs Review';d.body.source_token='';}}
 finally{if(generation===d.revision)d.pending=false}
}
async function changeSize(d,value){
 const existing=allRows().find(r=>d.body.product_id&&r.id&&num(r.product_id)===num(d.body.product_id)&&String(r.size_conversion_id)===value&&r.id!==d.original.id);
 if(existing){toast('This product-size already exists. Opening its pricing record.');return existing}
 d.body.size_conversion_id=value;d.body.manual_basis=data.sizes.find(s=>String(s.id)===String(value))?.measurement_type||d.body.manual_basis;d.body.id=String(value)===String(d.original.size_conversion_id)?d.original.id||0:0;d.body.version=d.body.id?d.original.version:0;
 d.body.packaging_setup_id=0;d.body.packaging_material_id=0;d.body.packaging_mode='setup';d.body.packaging_manual_cost='';d.body.packaging_confirmed=false;d.body.source_token='';await preview(d);return null;
}
async function saveDraft(d){
 if(d.busy||d.pending)throw Error('Wait for the cost preview to finish.');if(d.error)throw Error(d.error);
 d.busy=true;try{const payload={...d.body,request_id:d.requestId||(d.requestId=crypto.randomUUID())};return await request('save',{method:'POST',body:payload})}finally{d.busy=false}
}
root.addEventListener('input',e=>{
 const tr=e.target.closest('[data-row]');if(!tr||e.target.dataset.field!=='selling_price_inc_vat')return;
 const original=findRow(tr.dataset.row),d=draftFor(original);setWorkingPrice(d.body,e.target.value,bodyFor(d.original));d.requestId=null;d.error='';retainPending(d);updateRow(tr,d);
});
async function commitRow(target,explicit=false){
 const k=typeof target==='string'?target:target?.dataset.row,d=drafts.get(k);if(!d||d.busy||d.pending)return;const tr=rowElement(k)||d.element||(typeof target==='string'?null:target);clearTimeout(d.timer);
 if(!d.inflight&&priceSignature(d.body)===d.ack){retainPending(d);if(tr)paintSaveState(tr,d);draftCount();return}
 d.inflight=d.inflight||{row_key:d.sheetKey,revision:d.serverRevision,mutation_id:crypto.randomUUID(),body:JSON.parse(JSON.stringify(d.body))};
 const sent=d.inflight;d.busy=true;d.error='';retainPending(d);if(tr)paintSaveState(tr,d);
 try{const result=await request('autosave',{method:'POST',body:sent});
  const newer=priceSignature(d.body)!==priceSignature(sent.body);d.serverRevision=result.revision;d.inflight=null;d.saveRejected=false;d.ack=priceSignature(result.body);d.note=result.note||'';
  const saved={...result.row,client_key:k,sheet_key:d.sheetKey,sheet_revision:result.revision,sheet_body:result.body,sheet_note:result.note};d.original=saved;localRows.set(k,saved);data.rows=data.rows.filter(r=>{if(key(r)===k)return false;const superseded=!r.saved&&!drafts.has(key(r))&&((saved.website_key&&r.website_key===saved.website_key)||(!r.website_key&&num(saved.product_id)>0&&num(r.product_id)===num(saved.product_id)&&(r.size_conversion_id==null||String(r.size_conversion_id)===String(saved.size_conversion_id))));if(superseded)rowElement(key(r))?.remove();return !superseded});
  if(newer){d.body.id=result.body.id||0;d.body.version=result.body.version||0;d.row.id=d.body.id;d.row.version=d.body.version;d.row.saved=!!d.body.id;}else{d.body={...result.body};d.row={...saved};}
  if(tr&&saved.saved&&!saved.manual_name){$('[data-product-identity]',tr).innerHTML='<strong class="rp4-product-name">'+esc(saved.product_name)+'</strong>';tr.classList.remove('rp-sheet__row--new')}
  // Never replace the focused input, table, filters, or other row drafts.
  if(rowElement(k)||tr)updateRow(rowElement(k)||tr,d);else calculateDraft(d);
  if(priceSignature(d.body)===d.ack){try{localStorage.removeItem(pendingPrefix+d.sheetKey)}catch{}}else retainPending(d);
  if(!bulkPackagingBusy)schedulePricingSummary();
 }catch(x){
  // A validation rejection rolled back. A lost response must replay its original mutation.
  d.saveRejected=!!x.autosaveRejected;if(d.saveRejected)d.inflight=null;
  d.error=x.message;retainPending(d);if(rowElement(k)||tr)paintSaveState(rowElement(k)||tr,d)}
 finally{d.busy=false;if(rowElement(k)||tr)paintSaveState(rowElement(k)||tr,d);draftCount();if(!d.error)queueSave(rowElement(k)||tr,d)}
}
root.addEventListener('focusout',e=>{if(e.target.matches('[data-field="selling_price_inc_vat"]'))commitRow(e.target.closest('[data-row]'));setTimeout(orderVisibleRows,0)});
root.addEventListener('keydown',e=>{
 if(!e.target.matches('[data-field="selling_price_inc_vat"]'))return;const tr=e.target.closest('[data-row]');
 if(e.key==='Enter'){e.preventDefault();commitRow(tr)}
 if(e.key==='Escape'){const d=drafts.get(tr.dataset.row);if(d&&!d.busy&&!d.inflight){clearTimeout(d.timer);const prior=bodyFor(d.original);e.target.value=prior.selling_price_inc_vat??'';d.body.selling_price_inc_vat=e.target.value;if(prior.selling_price_source)d.body.selling_price_source=prior.selling_price_source;else delete d.body.selling_price_source;d.error='';updateRow(tr,d);if(priceSignature(d.body)===d.ack){try{localStorage.removeItem(pendingPrefix+d.sheetKey)}catch{}}}}
});
root.addEventListener('click',async e=>{
 const tr=e.target.closest('[data-row]');if(!tr||drafts.get(tr.dataset.row)?.committing)return;const original=findRow(tr.dataset.row),k=key(original);
 if(e.target.closest('[data-link-supplier]')){openCostLink(drafts.get(k)?.row||original);return}
 if(e.target.closest('[data-actions]')){openActions(tr);return}
 if(e.target.closest('[data-product-cell]')){openProductPicker(tr);return}
 if(e.target.closest('[data-size-cell]')){openSizePicker(tr);return}
 if(e.target.closest('[data-source-cell]')){openProductPicker(tr,true);return}
 if(e.target.closest('[data-website]')){openCellEditor(tr,'website');return}
 if(e.target.closest('[data-row-error]')){openActions(tr);return}
 if(e.target.closest('[data-cancel]')){cancelRow(tr);return}
 if(e.target.closest('[data-save]')){
  const d=draftFor(original);
  if(localRows.has(k)&&!d.serverRevision&&!original.saved)d.ack=null;
  await commitRow(tr,true);
 }
});
function freshProduct(pid){const p=data.products.find(p=>num(p.id)===num(pid));return {id:0,version:0,saved:false,product_id:pid,product_name:p?.product_name,short_code:p?.short_code,category:p?.product_category,basis:p?.costing_basis,size_conversion_id:null,website_key:'',selling_price_inc_vat:null,vat_treatment:'',effective_date:localDate()}}
let cellEditor=null,cellAnchor=null,cellResize=null;
function closeCellEditor(restore=true){cellResize?.disconnect();cellResize=null;cellEditor?.remove();cellEditor=null;cellAnchor?.setAttribute('aria-expanded','false');if(restore&&cellAnchor?.isConnected)cellAnchor.focus();cellAnchor=null}
function watchEditorSize(){positionEditor();if(typeof ResizeObserver!=='undefined'){cellResize?.disconnect();cellResize=new ResizeObserver(positionEditor);cellResize.observe(cellEditor)}}
function anchorEditor(popup,anchor){closeCellEditor(false);cellEditor=popup;cellAnchor=anchor;anchor.setAttribute('aria-expanded','true');document.body.append(popup);watchEditorSize();popup.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeCellEditor()}})}
function positionEditor(){if(!cellEditor||!cellAnchor?.isConnected)return;const rect=cellAnchor.getBoundingClientRect(),width=cellEditor.offsetWidth||340,height=cellEditor.offsetHeight;cellEditor.style.left=Math.max(12,Math.min(rect.left,innerWidth-width-12))+'px';cellEditor.style.top=Math.max(12,Math.min(rect.bottom+6,innerHeight-height-12))+'px'}
document.addEventListener('pointerdown',e=>{if(cellEditor&&!cellEditor.contains(e.target)&&!cellAnchor?.contains(e.target)&&!e.target.closest('[role="listbox"]'))closeCellEditor(false)});
window.addEventListener('resize',positionEditor);document.addEventListener('scroll',positionEditor,true);
function rowElement(k){return $$('[data-row]').find(tr=>tr.dataset.row===k)}
function renderPackagingSelection(){
 if(mode!=='pricing')return;
 for(const k of selectedPackagingRows)if(!findRow(k))selectedPackagingRows.delete(k);
 let bar=$('[data-pack-bulk-bar]',root);
 if(!bar){bar=document.createElement('div');bar.className='rp-sheet__bulk-packaging';bar.dataset.packBulkBar='';bar.innerHTML='<span data-pack-selected-count role="status"></span><button type="button" class="rp4-button" data-pack-bulk-open>Choose packaging for selected</button><button type="button" class="rp4-button" data-pack-selection-clear>Clear selection</button>';$('.rp-sheet__toolbar',root).after(bar);

 }
 const nodes=$$('[data-row]',root),chosen=nodes.filter(tr=>selectedPackagingRows.has(tr.dataset.row));
 nodes.forEach(tr=>{const selected=selectedPackagingRows.has(tr.dataset.row);$('[data-pack-select]',tr).checked=selected;tr.classList.toggle('is-packaging-selected',selected)});
 const toggle=$('[data-pack-select-page]',root);toggle.checked=nodes.length>0&&chosen.length===nodes.length;toggle.indeterminate=chosen.length>0&&chosen.length<nodes.length;
 bar.hidden=selectedPackagingRows.size===0;$('[data-pack-selected-count]',bar).textContent=selectedPackagingRows.size+' selected'+(selectedPackagingRows.size>chosen.length?' · '+(selectedPackagingRows.size-chosen.length)+' on other pages/filters':'');
}
root.addEventListener('change',e=>{
 if(e.target.matches('[data-pack-select]')){const k=e.target.closest('[data-row]').dataset.row;e.target.checked?selectedPackagingRows.add(k):selectedPackagingRows.delete(k);renderPackagingSelection()}
 if(e.target.matches('[data-pack-select-page]')){$$('[data-row]',root).forEach(tr=>e.target.checked?selectedPackagingRows.add(tr.dataset.row):selectedPackagingRows.delete(tr.dataset.row));renderPackagingSelection()}
});
root.addEventListener('click',e=>{if(e.target.closest('[data-pack-selection-clear]')){selectedPackagingRows.clear();renderPackagingSelection()}if(e.target.closest('[data-pack-bulk-open]'))openBulkPackaging()});
function openBulkPackaging(initial=''){
 if(bulkPackagingBusy||document.querySelector('[data-bulk-pack-dialog]'))return;
 const targets=[...selectedPackagingRows].map(k=>findRow(k)).filter(Boolean);if(!targets.length)return;
 const origin=document.activeElement,overlay=document.createElement('div');overlay.className='rp-cost-link-overlay';overlay.dataset.bulkPackDialog='';
 const commonSetups=(data.setups||[]).filter(s=>s.complete&&targets.every(r=>matchingSetups(drafts.get(key(r))?.body||bodyFor(r)).some(m=>num(m.id)===num(s.id))));
 overlay.innerHTML='<form class="rp-cost-link-dialog" role="dialog" aria-modal="true" aria-label="Apply packaging to selected products"><header><div><span class="rp-cost-link-eyebrow">COST WORKBOOK · BULK PACKAGING</span><h2>Packaging for '+targets.length+' selected rows</h2></div><button type="button" data-bulk-close aria-label="Close bulk packaging">×</button></header><div class="rp-cost-link-body"><p>Choose one packaging item for these exact rows. Existing packaging will be replaced; product sizes, supplier links and website prices stay unchanged.</p><label class="rp-bulk-pack-label">Search packaging<select data-bulk-packaging aria-label="Packaging for selected rows"><option value="">Choose packaging</option><optgroup label="Saved materials — one per finished item">'+options((data.materials||[]).filter(m=>m.cost_ex_vat!=null),m=>'material-'+m.id,m=>m.item_name+' · '+fmt(m.cost_ex_vat)+' · '+(m.supplier_name||'')+' · '+(m.supplier_sku||''))+'</optgroup><optgroup label="Setups compatible with every selected row">'+options(commonSetups,s=>'setup-'+s.id,s=>s.setup_name+' · '+fmt(s.cost_ex_vat))+'</optgroup></select></label><p data-bulk-pack-note role="status"></p><div class="rp-cost-link-table"><table><thead><tr><th>Product</th><th>Size</th><th>Current packaging cost</th></tr></thead><tbody>'+targets.map(r=>{const current=currentRow(r);return '<tr><td>'+esc(current.product_name||'New item')+'</td><td>'+esc(current.size_label||'Not selected')+'</td><td>'+fmt(current.packaging_cost_ex_vat)+'</td></tr>'}).join('')+'</tbody></table></div><p data-bulk-pack-result role="status"></p></div><footer><button type="button" data-bulk-close>Cancel</button><button type="submit" disabled>Apply to '+targets.length+' rows</button></footer></form>';
 document.body.append(overlay);const select=$('[data-bulk-packaging]',overlay),submit=$('[type="submit"]',overlay),result=$('[data-bulk-pack-result]',overlay);
 const close=()=>{if(bulkPackagingBusy)return;overlay.remove();origin?.focus({preventScroll:true})};
 $$('[data-bulk-close]',overlay).forEach(b=>b.addEventListener('click',close));overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
 overlay.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.target.closest('[role="listbox"]')){e.preventDefault();close()}if(e.key==='Tab'){const focusable=$$('button,input,select,[tabindex="0"]',overlay).filter(el=>!el.disabled&&!el.hidden&&!el.closest('[hidden]')&&el.getClientRects().length);if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable.at(-1)?.focus()}else if(!e.shiftKey&&document.activeElement===focusable.at(-1)){e.preventDefault();focusable[0]?.focus()}}});
 const chosen=()=>select.value.startsWith('material-')?(data.materials||[]).find(m=>num(m.id)===num(select.value.slice(9))):commonSetups.find(s=>num(s.id)===num(select.value.slice(6)));
 const update=()=>{const item=chosen();submit.disabled=!item;$('[data-bulk-pack-note]',overlay).textContent=item?'One packaging unit per selected row · '+fmt(item.cost_ex_vat)+' each, excluding VAT. Check the sizes below before applying.':'Select a saved material or a compatible setup.'};
 select.value=initial;select.addEventListener('change',update);themeSelects(overlay);update();($('.portal-custom-select-trigger',overlay)||select).focus();
 $('form',overlay).addEventListener('submit',async e=>{
  e.preventDefault();if(bulkPackagingBusy||!chosen())return;
  if(targets.some(r=>{const d=drafts.get(key(r));return d&&(d.busy||d.pending||d.inflight||d.error)})){result.textContent='Some selected rows have pending or failed saves. Finish or retry those saves before applying packaging.';return}
  bulkPackagingBusy=true;const controls=$$('input,select,button',root).concat($$('input,select,button',overlay)).map(el=>[el,el.disabled]);controls.forEach(([el])=>el.disabled=true);
  let saved=0,failed=0;const value=select.value;
  try{for(const r of targets){const k=key(r),d=draftFor(findRow(k));clearTimeout(d.timer);
    d.body.packaging_mode=value.startsWith('material-')?'material':'setup';d.body.packaging_material_id=value.startsWith('material-')?value.slice(9):0;d.body.packaging_setup_id=value.startsWith('setup-')?value.slice(6):0;d.body.packaging_manual_cost='';d.body.packaging_confirmed=false;retainPending(d);
    await preview(d);const tr=rowElement(k);if(d.previewError){d.error=d.previewError;failed++;if(tr)paintSaveState(tr,d);retainPending(d)}else{if(tr)updateRow(tr,d);await commitRow(k);if(d.error||priceSignature(d.body)!==d.ack){failed++}else{saved++;selectedPackagingRows.delete(k)}}
    result.textContent=saved+' saved · '+failed+' failed · '+(targets.length-saved-failed)+' remaining';
  }}finally{bulkPackagingBusy=false;controls.forEach(([el,disabled])=>el.disabled=disabled);renderPackagingSelection();schedulePricingSummary();}
  if(!failed){close();toast('Packaging saved for '+saved+' rows. Website prices unchanged.')}else{submit.disabled=true;result.textContent=saved+' saved; '+failed+' failed. Failed rows remain selected with their edits retained. Close this window and use each row’s Retry action.';$$('[data-bulk-close]',overlay).forEach(b=>b.textContent='Close')}
 });
}
async function cancelRow(tr){const k=tr.dataset.row,d=draftFor(findRow(k));if(d.busy)return;clearTimeout(d.timer);if(d.inflight){await commitRow(tr,true);if(d.error)return}if(d.original.saved){d.body=bodyFor(d.original);d.row={...d.original};d.error='';d.inflight=null;$('[data-field]',tr).value=d.body.selling_price_inc_vat??'';updateRow(tr,d);return}try{if(d.serverRevision){await request('autosave',{method:'POST',body:{row_key:d.sheetKey,revision:d.serverRevision,mutation_id:crypto.randomUUID(),body:d.body,archive:true}})}localStorage.removeItem(pendingPrefix+d.sheetKey);d.revision++;drafts.delete(k);localRows.delete(k);data.rows=data.rows.filter(r=>key(r)!==k);tr.remove();draftCount()}catch(e){d.error=e.message;paintSaveState(tr,d)}}
function addSheetRow(pid=0,template=null){const manual=template?.manual_name?{manual_name:template.manual_name,manual_code:template.manual_code,manual_category:template.manual_category,manual_basis:template.manual_basis,product_name:template.manual_name,short_code:template.manual_code,category:template.manual_category}:{};const r={...freshProduct(pid),...manual,client_key:'draft-'+crypto.randomUUID()},k=key(r);localRows.set(k,r);const d=draftFor(r);if(pid||manual.manual_name)d.ack=null;$('[data-empty]')?.remove();$('[data-rp-rows]').insertAdjacentHTML('beforeend',rowHTML(r));const tr=rowElement(k);if(pid||manual.manual_name){preview(d).then(()=>{if(tr.isConnected)updateRow(tr,d)});openSizePicker(tr)}else openProductPicker(tr);queueSave(tr,d);draftCount();return tr}
function showExisting(r){closeCellEditor();let tr=rowElement(key(r));if(!tr){$('[data-rp-rows]').insertAdjacentHTML('beforeend',rowHTML(r));tr=rowElement(key(r))}const input=$('[data-field="selling_price_inc_vat"]',tr);input.focus();toast('Existing product-size record selected. No duplicate created.')}
function decorateCostLink(tr,r){
 const cell=$('[data-source-cell]',tr);if(!cell||!r)return;
 $('[data-piece-note]',cell)?.remove();
 if(r.piece_basis){
  const note=document.createElement('small'),basis=r.piece_basis;
  note.dataset.pieceNote='';
  note.textContent=basis.invoice+' · '+basis.purchased+' × '+basis.multiplier+' · '+basis.received+' received · N$'+Number(basis.per_piece).toFixed(6)+' / '+basis.piece+(r.conversion_base_value?' × '+r.conversion_base_value:'');
  const counts=Object.entries(r.pack_availability||{}).map(([location,count])=>'Location '+location+' · '+count+' packs');
  note.textContent+=' · '+basis.stock_mode+' · '+(counts.join(', ')||'Awaiting stock count');
  cell.append(note);
 }
 $('[data-link-supplier]',cell)?.remove();
 if(r.piece_basis)return;
 const button=document.createElement('button');button.type='button';button.className='rp-cost-link-button';button.dataset.linkSupplier='';
 button.textContent=r.website_key?(num(r.product_id)?'Correct / Remove Supplier Link':'Link Supplier Cost'):'Link Website Product';cell.append(button);
 let flags=$('[data-cost-flags]',tr);if(!flags){flags=document.createElement('small');flags.dataset.costFlags='';$('.retail-pricing__status',tr).parentElement.append(flags);}
 flags.textContent=[r.website_key?'Website Linked':'Website Not Linked',num(r.product_id)?(r.product_cost_per_unit==null?'Supplier Linked · Size/Cost Review':'Supplier Cost Linked'):'Supplier Cost Missing',r.packaging_cost_ex_vat==null?'Packaging Missing':'Packaging Linked'].join(' · ');
}
// The server checks the supplier's internal rows plus the selected website sizes.
function matchesCostSelection(row,selection){
 if(!row)return false;
 const [parent,variation]=String(row.website_key||'').split(':');
 return (num(row.product_id)>0&&num(row.product_id)===selection.product_id)||
  (num(parent)===selection.website_product_id&&(!num(selection.website_variation_id)||num(variation)===num(selection.website_variation_id)));
}
function draftMatchesCostSelection(d,selection){
 return [d.original,d.body,d.inflight?.body].some(row=>matchesCostSelection(row,selection));
}
let costLinkOverlay=null;
function openCostLink(row={}){
 if(costLinkOverlay)return;closeCellEditor(false);const focus=document.activeElement,overlay=document.createElement('div');costLinkOverlay=overlay;overlay.className='rp-cost-link-overlay';
 overlay.innerHTML='<form class="rp-cost-link-dialog" role="dialog" aria-modal="true" aria-label="Link supplier cost to website product"><header><div><span class="rp-cost-link-eyebrow">COST WORKBOOK · PRODUCT MATCHING</span><h2>Link Supplier Cost</h2></div><button type="button" data-link-close aria-label="Close supplier link">×</button></header><div class="rp-cost-link-body"><p class="rp-cost-link-intro">Connect an approved supplier cost to the same website product and grade. Preview the cost for each size before confirming.</p><div class="rp-cost-link-fields"><section><span class="rp-cost-link-step">01 · WEBSITE PRODUCT</span><label for="rp-link-website">Choose website product</label><select id="rp-link-website" name="website_product_id" aria-label="Website product"><option value="">Select website product</option></select><small>Search the dropdown by product name or website SKU.</small><label for="rp-link-variation">Apply supplier cost to</label><select id="rp-link-variation" name="website_variation_id" aria-label="Website variation"><option value="">Choose a variation</option></select><small>Choose one shape or variation. Use all sizes only when they share the same supplier source.</small></section><section><span class="rp-cost-link-step">02 · SUPPLIER COST</span><label for="rp-link-supplier">Choose supplier cost</label><select id="rp-link-supplier" name="product_id" aria-label="Supplier cost product"><option value="">Select supplier cost product</option></select><small>Search by product, internal code or supplier. Suggestions are not automatic matches.</small></section></div><div class="rp-cost-link-preview-action"><button type="button" data-link-preview>Preview Selected Match</button><span>Only the selected variation(s) will be linked.</span></div><div data-link-results aria-live="polite"></div><label class="rp-cost-link-confirm"><input name="confirmed" type="checkbox"><span>I confirm these are the same product and grade, and approve this link for the displayed website sizes.</span></label><p class="rp-cost-link-note">Existing working prices, website prices, stock, names and purchase/pricing history are preserved. Missing sizes and packaging remain flagged, not treated as zero.</p><p data-link-error role="alert"></p></div><footer><button type="button" data-link-close>Cancel</button><button type="submit" disabled>Confirm Supplier Link</button></footer></form>';
 document.body.append(overlay);const form=$('form',overlay),results=$('[data-link-results]',form),error=$('[data-link-error]',form),apply=$('[type="submit"]',form);let plan=null,busy=false,removing=false,selectionRevision=0;
 const removal=document.createElement('section');removal.className='rp-cost-link-removal';removal.hidden=true;removal.innerHTML='<strong>Correct an existing match</strong><p>Remove the incorrect link first, then select the correct supplier. No invoice, website price or historical pricing version is deleted.</p><button type="button" data-unlink-preview>Preview Removal of Current Link</button><label>Reason for correction<textarea name="unlink_reason" maxlength="1000" rows="2" placeholder="Explain why this match is incorrect"></textarea></label>';$('.rp-cost-link-fields',form).after(removal);
 const parentMap=new Map();for(const w of data.website){const id=String(w.product_id);if(!parentMap.has(id))parentMap.set(id,{...w,skus:new Set()});if(w.sku)parentMap.get(id).skus.add(w.sku)}
 const parents=[...parentMap.values()].map(w=>({...w,searchSkus:[...w.skus].join(' / ')}));
 const words=s=>new Set(String(s||'').toLowerCase().match(/[a-z]+/g)||[]);
 function choices(){
  const selectedSite=form.elements.website_product_id.value,selectedProduct=form.elements.product_id.value;
  form.elements.website_product_id.innerHTML='<option value="">Select website product</option>'+parents.map(w=>'<option value="'+w.product_id+'">'+esc(w.product_name+(w.searchSkus?' · '+w.searchSkus:''))+'</option>').join('');form.elements.website_product_id.value=selectedSite;
  const selected=parents.find(w=>String(w.product_id)===selectedSite),tokens=words(selected?.product_name);
  const candidates=data.products.filter(p=>p.landed_cost_id).map(p=>({p,score:[...words(p.product_name)].filter(w=>tokens.has(w)).length})).sort((a,b)=>b.score-a.score||a.p.product_name.localeCompare(b.p.product_name));
  form.elements.product_id.innerHTML='<option value="">Select supplier cost product</option>'+candidates.map(({p,score})=>'<option value="'+p.id+'">'+(score?'Suggested · ':'')+esc(p.product_name+' · '+p.short_code+' · '+(p.supplier_name||''))+'</option>').join('');form.elements.product_id.value=selectedProduct;
 }
 const invalidate=()=>{selectionRevision++;plan=null;removing=false;apply.disabled=true;apply.textContent='Confirm Supplier Link';$('.rp-cost-link-confirm span',form).textContent='I confirm these are the same product and grade, and approve this link for the displayed website sizes.';form.elements.confirmed.checked=false;results.replaceChildren();error.textContent='';};
 function variationChoices(preferred){
  const control=form.elements.website_variation_id,parent=num(form.elements.website_product_id.value),sites=data.website.filter(w=>num(w.product_id)===parent),old=preferred??control.value;
  control.innerHTML='<option value="">Choose a variation</option>'+sites.filter(w=>num(w.variation_id)>0).map(w=>'<option value="'+w.variation_id+'">'+esc(w.variation_name||w.sku||('Variation #'+w.variation_id))+'</option>').join('')+'<option value="0">'+(sites.some(w=>num(w.variation_id)>0)?'All sizes / variations — same source cost':'This product — 1 unit')+'</option>';
  control.value=sites.some(w=>String(w.variation_id)===String(old))||String(old)==='0'?String(old):sites.length===1?String(sites[0].variation_id):'';
 }
 const updateRemoval=()=>{const parent=num(form.elements.website_product_id.value),variation=form.elements.website_variation_id.value,p=data.products.find(p=>num(p.woo_product_id)===parent&&num(p.woo_variation_id)===num(variation));removal.hidden=!parent||variation===''||!p;removal.dataset.productId=p?.id||'';};
 const searchFeedback=e=>{if(!e.target.matches('[data-cost-select-search]')||!$('.portal-custom-select-trigger[aria-expanded="true"]',form))return;const popup=e.target.closest('.portal-select-popup');if(!popup)return;let empty=$('[data-link-no-results]',popup);if(!empty){empty=document.createElement('p');empty.dataset.linkNoResults='';empty.setAttribute('role','status');empty.textContent='No matching products. Try another name, code or supplier.';popup.append(empty)}empty.hidden=$$('.portal-select-option',popup).some(o=>!o.hidden&&!o.disabled)};
 document.addEventListener('input',searchFeedback);
 const close=()=>{if(busy)return;window.PortalCustomSelect?.close(false);document.removeEventListener('input',searchFeedback);overlay.remove();costLinkOverlay=null;focus?.focus();};
 $$('[data-link-close]',overlay).forEach(b=>b.onclick=close);overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
 overlay.addEventListener('keydown',e=>{if(e.defaultPrevented)return;if(e.key==='Escape'){e.stopPropagation();if($('.portal-select-popup.is-open')){window.PortalCustomSelect?.close(true);return}close()}if(e.key==='Tab'){const nodes=$$('button:not([disabled]),input:not([disabled]),select:not([disabled])',form).filter(n=>n.tabIndex>=0&&n.getClientRects().length),first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}});
 choices();form.elements.website_product_id.value=String(row.website_key?.split(':')[0]||'');form.elements.product_id.value=String(row.product_id||'');choices();
 const existingLink=data.products.find(p=>num(p.id)===num(row.product_id)&&num(p.woo_product_id)===num(form.elements.website_product_id.value));
 variationChoices(existingLink?String(num(existingLink.woo_variation_id)):(row.website_key?.split(':')[1]??''));themeSelects(form);
 updateRemoval();['website_product_id','product_id','website_variation_id'].forEach(k=>form.elements[k].onchange=()=>{invalidate();choices();if(k==='website_product_id')variationChoices('');updateRemoval()});
 const selectedInput=()=>({product_id:num(form.elements.product_id.value),website_product_id:num(form.elements.website_product_id.value),website_variation_id:form.elements.website_variation_id.value});
 $('[data-unlink-preview]',form).onclick=async()=>{
  if(busy)return;invalidate();const revision=selectionRevision,input={...selectedInput(),product_id:num(removal.dataset.productId)};busy=true;
  try{const result=await request('cost-unlink-preview',{method:'POST',body:input});if(revision!==selectionRevision)return;plan={...result,input};removing=true;
   results.innerHTML='<h3>Remove '+esc(result.supplier_product)+' → '+esc(result.website_product)+'</h3><p>These sizes will show Supplier Cost Missing. Current costs and margins will remain blank until you confirm the correct source. Working prices stay unchanged.</p><div class="rp-cost-link-table"><table><thead><tr><th>Website Size</th><th>Working Price Retained</th></tr></thead><tbody>'+result.rows.map(r=>'<tr><td>'+esc(r.variation||r.website_key)+'</td><td>'+fmt(r.working_price)+'</td></tr>').join('')+'</tbody></table></div>';
   $('.rp-cost-link-confirm span',form).textContent='I confirm removal of this supplier link for all displayed sizes, with prices and history retained.';apply.textContent='Confirm Removal';apply.disabled=false;
  }catch(e){if(revision===selectionRevision)error.textContent=e.message}finally{busy=false}
 };
 $('[data-link-preview]',form).onclick=async()=>{
  if(busy)return;invalidate();const revision=selectionRevision,input=selectedInput();if(input.website_variation_id===''){error.textContent='Choose a specific variation, or explicitly choose all sizes.';form.elements.website_variation_id.focus();return}busy=true;const previewButton=$('[data-link-preview]',form);previewButton.disabled=true;previewButton.textContent='Preparing preview…';results.setAttribute('aria-busy','true');
  try{const result=await request('cost-link-preview',{method:'POST',body:input});if(revision!==selectionRevision)return;plan={...result,input};
   results.innerHTML='<h3>'+esc(result.supplier_product+' → '+result.website_product)+'</h3>'+(result.warning?'<p role="alert">'+esc(result.warning)+'</p>':'')+'<p>'+esc(result.short_code)+' · '+fmt(result.cost_per_base)+' / '+esc(result.base_unit)+'</p><div class="rp-cost-link-table"><table><thead><tr><th>Website Size</th><th>Contents Cost</th><th>Working Price</th><th>Review</th></tr></thead><tbody>'+result.rows.map(r=>'<tr><td>'+esc(r.variation||r.size)+'</td><td>'+fmt(r.contents_cost)+'</td><td>'+fmt(r.working_price)+'</td><td>'+esc(r.contents_cost==null?'Size / source review':r.packaging_missing?'Packaging Missing':'Cost available')+'</td></tr>').join('')+'</tbody></table></div>';apply.disabled=false;
  }catch(e){if(revision===selectionRevision)error.textContent=e.message}finally{busy=false;previewButton.disabled=false;previewButton.textContent='Preview Selected Match';results.removeAttribute('aria-busy')}
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!plan)return;if(!form.elements.confirmed.checked){error.textContent=removing?'Confirm removal of this supplier link after reviewing the sizes.':'Confirm that both names refer to the same product and grade.';return}const selection=plan.input;
  const pending=[...drafts.values()].filter(d=>hasPendingEdit(d)&&draftMatchesCostSelection(d,selection));
  if(pending.length){error.textContent=pendingSaveMessage(pending);return}
  if(removing&&!form.elements.unlink_reason.value.trim()){error.textContent='Enter a reason for correcting this supplier link.';form.elements.unlink_reason.focus();return}
  busy=true;apply.disabled=true;form.inert=true;
  const wasRemoval=removing;
  try{
   const result=await request(wasRemoval?'cost-unlink-save':'cost-link-save',{method:'POST',body:{...selection,token:plan.token,confirmed:true,...(wasRemoval?{reason:form.elements.unlink_reason.value.trim()}:{})}});
   busy=false;close();
   for(const [k,d] of drafts){
    if(!hasPendingEdit(d)&&draftMatchesCostSelection(d,selection)){clearTimeout(d.timer);drafts.delete(k)}
   }
   for(const [k,r] of localRows){if(!drafts.has(k)&&matchesCostSelection(r,selection))localRows.delete(k)}
   if(!await loadPricing()){toast('Supplier link '+(wasRemoval?'removed':'saved')+'. Refresh the pricing sheet to see the latest rows.',true);return}
   toast(result.message);
   if(wasRemoval)openCostLink({website_key:selection.website_product_id+':'+selection.website_variation_id,product_id:0});
  }catch(e){invalidate();error.textContent=e.message}finally{busy=false;form.inert=false;apply.disabled=!plan}
 };
 ($('.portal-custom-select-trigger',form)||form.elements.website_product_id).focus();
}
$('[data-rp-matching]')?.addEventListener('click',()=>openCostLink());
function openProductPicker(tr,sourceOnly=false){
 const original=findRow(tr.dataset.row);if(original.saved&&!sourceOnly)return;const popup=document.createElement('div');popup.className='rp-sheet__popover';popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Search existing product');popup.innerHTML='<input class="rp-sheet__popover-search" type="search" aria-label="Search existing product" placeholder="Product, code, category or supplier reference"><div data-product-options role="listbox"></div>';
 const input=$('input',popup),results=$('[data-product-options]',popup),render=()=>{const q=input.value.trim().toLowerCase();results.innerHTML=data.products.filter(p=>[p.product_name,p.short_code,p.product_category,p.supplier_references].join(' ').toLowerCase().includes(q)).slice(0,60).map(p=>'<button type="button" role="option" class="rp-sheet__popover-option" data-pid="'+p.id+'"><span>'+esc(p.product_name)+' — '+esc(p.short_code)+'</span><small>'+esc(p.product_category||'Uncategorised')+' · '+(p.landed_status==='complete'?'Approved landed cost available':'Costing required')+'</small></button>').join('')||'<p>No existing products found.</p>';positionEditor()};
 input.addEventListener('input',render);popup.addEventListener('click',async e=>{const item=e.target.closest('[data-pid]');if(!item)return;const d=draftFor(original);if(d.busy)return;if(sourceOnly){d.body.product_id=num(item.dataset.pid);}else{const previous=d.body;d.body={...previous,...bodyFor(freshProduct(num(item.dataset.pid))),website_key:previous.website_key,website_confirmed:previous.website_confirmed,selling_price_inc_vat:previous.selling_price_inc_vat};d.row={...freshProduct(num(item.dataset.pid))};}d.requestId=null;closeCellEditor();updateRow(tr,d);await preview(d);if(tr.isConnected)updateRow(tr,d);$('[data-size-cell]',tr).focus()});
 popup.addEventListener('keydown',e=>{const opts=$$('button[role="option"]',popup);if(e.key==='ArrowDown'){e.preventDefault();const i=opts.indexOf(document.activeElement);opts[Math.min(i+1,opts.length-1)]?.focus()}if(e.key==='ArrowUp'){e.preventDefault();const i=opts.indexOf(document.activeElement);if(i<=0)input.focus();else opts[i-1].focus()}if(e.key==='Enter'&&document.activeElement===input){e.preventDefault();opts[0]?.click()}});
 if(!sourceOnly){const manual=document.createElement('div');manual.className='pp-manual-fields';manual.innerHTML='<strong>Or enter a new product</strong><label>Product name<input data-manual="manual_name"></label><label>Short code<input data-manual="manual_code"></label><label>Category<input data-manual="manual_category" list="pp-category-options"></label><datalist id="pp-category-options">'+[...new Set(data.products.map(p=>p.product_category).filter(Boolean))].map(c=>'<option value="'+esc(c)+'">').join('')+'</datalist><small>Saved internally. No website product is created.</small>';popup.append(manual);const current=draftFor(original);$$('[data-manual]',manual).forEach(el=>el.value=current.body[el.dataset.manual]||'');manual.addEventListener('input',e=>{if(!e.target.dataset.manual)return;const d=draftFor(original);d.body.website_origin=false;d.body[e.target.dataset.manual]=e.target.value;d.row.product_name=d.body.manual_name;d.row.short_code=d.body.manual_code;d.row.category=d.body.manual_category;d.error='';updateRow(tr,d)});}anchorEditor(popup,$(sourceOnly?'[data-source-cell]':'[data-product-cell]',tr));render();input.focus();
}
function openSizePicker(tr){
 const original=findRow(tr.dataset.row),source=drafts.get(tr.dataset.row),b=source?.body||bodyFor(original);if(source?.busy)return;
 const popup=document.createElement('div');popup.className='rp-sheet__popover';popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Select size');popup.innerHTML='<strong>Select Size / Variation</strong><div role="listbox">'+sizesFor(b.product_id).map(s=>{const existing=allRows().find(r=>r.saved&&num(r.product_id)===num(b.product_id)&&String(r.size_conversion_id)===String(s.id));return '<button type="button" role="option" class="rp-sheet__popover-option" data-size="'+s.id+'">'+esc(s.label)+(existing?'<small>Already priced — open existing row</small>':'')+'</button>'}).join('')+'</div>';
 popup.addEventListener('click',async e=>{const choice=e.target.closest('[data-size]');if(!choice)return;const value=choice.dataset.size,existing=allRows().find(r=>r.saved&&num(r.product_id)===num(b.product_id)&&String(r.size_conversion_id)===value);if(existing){showExisting(existing);return}const other=[...localRows.values()].find(r=>b.product_id&&key(r)!==tr.dataset.row&&num((drafts.get(key(r))?.body||bodyFor(r)).product_id)===num(b.product_id)&&String((drafts.get(key(r))?.body||bodyFor(r)).size_conversion_id)===value);if(other){showExisting(other);return}let target=tr,d=source||draftFor(original);closeCellEditor();if(original.saved){target=addSheetRow(b.product_id);closeCellEditor();d=drafts.get(target.dataset.row)}await changeSize(d,value);if(target.isConnected){updateRow(target,d);$('[data-packaging]',target).focus()}});
 anchorEditor(popup,$('[data-size-cell]',tr));$('button',popup)?.focus();
}
async function discardRejectedEdit(d){
 const retained=d.retained,signature=priceSignature(d.body),k=key(d.original);
 try{
  const latest=await request('bootstrap');
  if(!Array.isArray(latest.rows)||!Array.isArray(latest.sheet_entries))throw Error('Could not load the latest saved row. Your edit is still here.');
  if(drafts.get(k)!==d||d.busy||d.inflight||!d.saveRejected||priceSignature(d.body)!==signature)return;
  clearTimeout(d.timer);clearTimeout(d.previewTimer);
  const storageKey=pendingPrefix+d.sheetKey;
  if(retained&&localStorage.getItem(storageKey)===retained)localStorage.removeItem(storageKey);
  drafts.delete(k);localRows.delete(k);
  await loadPricing(latest);
 }catch(e){toast(e.message,true)}
}
function openActions(tr){
 const original=findRow(tr.dataset.row),d=drafts.get(tr.dataset.row);if(d?.busy)return;const popup=document.createElement('div');popup.className='rp-sheet__actions-menu';popup.setAttribute('role','menu');
 const entries=[['size','Add Another Size'],['cost','View Cost Breakdown'],['history','View Pricing History'],['refresh','Refresh Product Cost'],['website','Link Website Variation']];if(d?.error)entries.push(['retry','Retry Save'],['cancel','Cancel Changes']);if(d?.saveRejected)entries.push(['latest','Discard local edits and load saved row']);if(!original.saved)entries.push(['remove','Remove Draft Row']);
 popup.innerHTML=(d?.error?'<p role="alert">'+esc(d.error)+'</p>':'')+entries.map(([id,label])=>'<button type="button" role="menuitem" data-action="'+id+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>'+label+'</button>').join('');
 popup.addEventListener('click',async e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(!action)return;closeCellEditor();if(action==='latest'){await discardRejectedEdit(d);return}if(action==='size')addSheetRow(d?.body.product_id||original.product_id,d?.body||bodyFor(original));if(action==='cost'||action==='history')openDrawer(original);if(action==='website')openCellEditor(tr,'website');if(action==='remove'||action==='cancel')cancelRow(tr);if(action==='refresh'){const draft=draftFor(original);await preview(draft);if(tr.isConnected)updateRow(tr,draft);if(!draft.error&&original.saved)await commitRow(tr)}if(action==='retry'){d.error='';await commitRow(tr,true)}});
 popup.addEventListener('keydown',e=>{const items=$$('button',popup),i=items.indexOf(document.activeElement);if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()}});anchorEditor(popup,$('[data-actions]',tr));$('button',popup).focus();
}
function matchingSetups(b){const p=data.products.find(p=>num(p.id)===num(b.product_id))||{product_category:b.manual_category,product_name:b.manual_name};const category=categoryNames(p.product_category).map(v=>v.toLowerCase()),name=String(p.product_name||'').trim().toLowerCase();return data.setups.filter(s=>String(s.size_conversion_id)===String(b.size_conversion_id)&&(s.scope_type==='default'||s.scope_type==='category'&&category.includes(categoryText(s.scope_label).toLowerCase())||s.scope_type==='product'&&((num(s.scope_reference)>0&&[String(b.product_id),String(p.woo_product_id)].includes(String(s.scope_reference)))||(name!==''&&String(s.scope_label||'').trim().toLowerCase()===name))))}
function openCellEditor(tr,kind){
 const original=findRow(tr.dataset.row),source=draftFor(original),b={...source.body};if(source.busy)return;
 const popup=document.createElement('form');popup.className='pp-cell-popover';popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Optional website link');
 popup.innerHTML='<header><strong>Link Website (optional)</strong><button type="button" data-pop-close aria-label="Close">×</button></header><label>Exact website variation<select name="website_key">'+websiteOptions()+'</select></label><label class="rp4-check"><input name="website_confirmed" type="checkbox">I confirm this is the exact product and size</label><p>Linking does not change your workbook selling price or publish prices to WooCommerce.</p><p data-pop-error role="alert"></p><footer><button type="button" data-pop-close>Cancel</button><button type="submit">Apply to row</button></footer>';
 for(const [n,v]of Object.entries(b)){const el=popup.elements[n];if(el){if(el.type==='checkbox')el.checked=!!v;else el.value=v??''}}
 popup.addEventListener('change',e=>{if(e.target.name==='website_key')popup.elements.website_confirmed.checked=false});
 $$('[data-pop-close]',popup).forEach(el=>el.onclick=()=>closeCellEditor());popup.addEventListener('keydown',e=>{if(e.key==='Tab'){const items=$$('button,input,select',popup).filter(n=>!n.closest('[hidden]'));if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus()}}});
 popup.addEventListener('submit',async e=>{e.preventDefault();if(source.busy)return;const d={...source,row:{...source.row},body:{...source.body,website_key:popup.elements.website_key.value,website_confirmed:popup.elements.website_confirmed.checked,website_origin:!!popup.elements.website_key.value},revision:0,error:''};if(d.body.website_key&&!d.body.website_confirmed){$('[data-pop-error]',popup).textContent='Confirm the exact website product and size.';return}const button=$('[type="submit"]',popup);button.disabled=true;clearTimeout(source.timer);await preview(d);if(cellEditor!==popup){queueSave(tr,source);return}if(d.previewError){$('[data-pop-error]',popup).textContent=d.previewError;button.disabled=false;queueSave(tr,source);return}drafts.set(tr.dataset.row,d);updateRow(tr,d);closeCellEditor();if(original.saved)await commitRow(tr)});
 anchorEditor(popup,$('[data-website]',tr));themeSelects(popup);($('.portal-custom-select-trigger',popup)||$('select',popup)).focus();
}
async function loadPricing(latest){
 packagingOptionsCache.clear();
 const requestedSheetRevisions=new Map([...localRows].map(([k,r])=>[k,r.sheet_revision]));
 try{data=latest||await request('bootstrap');
  // Retired server drafts must not linger as duplicate supplier rows. Never discard pending edits.
  const activeSheetKeys=new Set((data.sheet_entries||[]).map(entry=>entry.row_key));
  for(const [k,r] of localRows){const d=drafts.get(k),clean=!d||(!d.busy&&!d.inflight&&!d.pending&&priceSignature(d.body)===d.ack);if(r.sheet_revision>0&&requestedSheetRevisions.get(k)===r.sheet_revision&&!activeSheetKeys.has(r.sheet_key)&&clean){clearTimeout(d?.timer);drafts.delete(k);localRows.delete(k);selectedPackagingRows.delete(k);}}
  const draftKeys=new Map([...drafts].map(([k,d])=>[d.sheetKey,k]));
  for(const entry of data.sheet_entries||[]){
   const k=draftKeys.get(entry.row_key)||[...localRows.keys()].find(k=>localRows.get(k).sheet_key===entry.row_key)||entry.row_key;
   const r={...entry.row,client_key:k,sheet_key:entry.row_key,sheet_revision:entry.revision,sheet_body:entry.body,sheet_note:entry.note};
   const liveDraft=drafts.get(k);
   if(liveDraft&&!hasPendingEdit(liveDraft)){
    liveDraft.serverRevision=entry.revision;liveDraft.original=r;liveDraft.row={...r};
    liveDraft.body={...entry.body};liveDraft.ack=priceSignature(entry.body);
   }
   localRows.set(k,liveDraft?.original||r);
   data.rows=data.rows.filter(row=>key(row)!==k&&!(r.id&&num(row.id)===num(r.id))&&
    !(entry.body.website_key&&row.website_key===entry.body.website_key)&&
    !(!row.saved&&!row.website_key&&num(r.product_id)>0&&num(row.product_id)===num(r.product_id)&&(row.size_conversion_id==null||String(row.size_conversion_id)===String(r.size_conversion_id))));
  }
  if(!loadPricing.recovered){loadPricing.recovered=true;try{for(const storedKey of Object.keys(localStorage)){if(!storedKey.startsWith(pendingPrefix))continue;const stored=JSON.parse(localStorage.getItem(storedKey));if(!stored?.sheetKey||!stored.body)continue;const k=[...localRows.keys()].find(k=>localRows.get(k).sheet_key===stored.sheetKey)||key(stored.original),r={...stored.original,client_key:k,sheet_key:stored.sheetKey};const persisted=localRows.get(k)||data.rows.find(row=>key(row)===k);
   // Older clients retained untouched catalogue rows when an editor was opened.
   const serverBody=persisted&&bodyFor(persisted);
   if(!stored.inflight&&serverBody&&priceSignature(serverBody)===priceSignature(stored.body)){
    localStorage.removeItem(storedKey);continue;
   }
   localRows.set(k,r);data.rows=data.rows.filter(row=>key(row)!==k&&!(r.id&&num(row.id)===num(r.id)));const d={original:r,row:{...r},body:stored.body,sheetKey:stored.sheetKey,serverRevision:stored.serverRevision,ack:null,inflight:stored.inflight,revision:0,error:''};drafts.set(k,d);calculateDraft(d)}}catch(e){toast('Some locally retained edits could not be restored. '+e.message,true)}}
  const f=$('[data-rp-filters]');for(const n of ['category','supplier']){const selected=f.elements[n].value,values=allRows().flatMap(r=>n==='category'?categoryNames((drafts.get(key(r))?.row||r).category):[r.supplier]).filter(Boolean);f.elements[n].innerHTML='<option value="">All '+(n==='category'?'categories':'suppliers')+'</option>'+[...new Set(values)].sort().map(v=>'<option>'+esc(v)+'</option>').join('');f.elements[n].value=selected}
 const selected=f.elements.size.value;f.elements.size.innerHTML='<option value="">All sizes</option>'+options(data.sizes,s=>s.id,s=>s.label);f.elements.size.value=selected;renderPricing();drafts.forEach(d=>queueSave(rowElement(key(d.original)),d));
 if(!loadPricing.matchingOpened&&new URLSearchParams(location.search).get('matching')==='1'){loadPricing.matchingOpened=true;openCostLink();}
  return true;
 }catch(x){toast(x.message,true);return false}
}
const tiles=entries=>entries.map(([label,value])=>'<div class="rp4-cost-tile"><span class="rp4-cost-tile-label">'+esc(label)+'</span><strong class="rp4-cost-tile-value">'+esc(value)+'</strong></div>').join('');
function fillDrawer(){
 const d=drawerDraft;if(!d)return;renderSaveSummary();const r=d.row,b=d.body,p=data.products.find(p=>num(p.id)===num(b.product_id));
 $('[data-rp-source-details]').innerHTML=tiles([['Product',r.product_name||'Select product'],['Short Code',r.short_code||'—'],['Category',r.category||'—'],['Supplier source',r.supplier||'Not available'],['Source date',r.cost_date||'Not available'],['Costing basis',r.basis||p?.costing_basis||'—']]);
 $('[data-rp-costs]').innerHTML=tiles([['Supplier cost / base',fmt(r.supplier_cost_per_base)],['Inbound freight / base',fmt(r.transport_cost_per_base)],['Landed cost / selected size',fmt(r.product_cost_per_unit)],['Packaging / selected size',fmt(r.packaging_cost_ex_vat)],['Total finished cost / unit',fmt(r.total_cost_ex_vat)]]);
 $('[data-rp-profit]').innerHTML=tiles([['Price excl. VAT',fmt(r.selling_price_ex_vat)],['Gross profit / unit',fmt(r.profit_per_unit)],['Gross Profit %',pct(r.margin_percent)]]);
 $('[data-rp-inventory]').innerHTML=tiles([['Website qty',r.website_stock_quantity??'Unknown'],['Stock cost',fmt(r.stock_cost)],['Website retail value',fmt(r.retail_value)],['Projected gross profit',fmt(r.projected_profit)]]);
 $('[data-rp-website-details]').textContent=[r.website_name,'SKU: '+(r.website_sku||'—'),'Website price: '+fmt(r.website_price_inc_vat),'Synced: '+(r.website_sync_at||'Not synced')].join(' · ');
 $('[data-rp-issues]').textContent=(r.issues||[]).join(' · ');$('[data-rp-error]').textContent=d.error||'';
 form.querySelector('[type="submit"]').textContent=b.id?'Save Pricing':d.original.id?'Save as New Size':'Save Pricing';
 form.querySelector('[type="submit"]').disabled=!!d.pending||d.busy||!b.product_id;
}
function drawerControls(){
 const b=drawerDraft.body;form.elements.size_conversion_id.innerHTML='<option value="">Choose size</option>'+options(sizesFor(b.product_id),s=>s.id,s=>s.label);
 form.elements.packaging_setup_id.innerHTML='<option value="0">Automatic matching setup</option>'+options(matchingSetups(b),s=>s.id,s=>s.setup_name+' · '+fmt(s.cost_ex_vat));
 form.elements.website_key.innerHTML=websiteOptions();
 for(const [n,v]of Object.entries(b)){const el=form.elements[n];if(el){if(el.type==='checkbox')el.checked=!!v;else el.value=v??''}}
 // The shared picker renders a separate label; synchronize it without triggering another preview.
 form.elements.effective_date.dispatchEvent(new Event('change'));
 form.elements.size_conversion_id.disabled=!!b.id;
 form.elements.packaging_material_id.innerHTML='<option value="0">Choose saved material</option>'+options(data.materials||[],m=>m.id,m=>m.item_name+' · '+fmt(m.cost_ex_vat));form.elements.packaging_material_id.value=b.packaging_material_id||0;$('[data-pack-material]',form).hidden=b.packaging_mode!=='material';$('[data-pack-setup]',form).hidden=b.packaging_mode!=='setup';$('[data-pack-manual]',form).hidden=b.packaging_mode!=='manual';$('[data-pack-confirm]',form).hidden=['setup','material'].includes(b.packaging_mode);
 $('[data-pack-confirm] span',form).textContent=b.packaging_mode==='none'?'I confirm no packaging is needed for this size':'Owner confirms this cost (otherwise an estimate)';
 themeSelects(drawer);fillDrawer();
}
async function openDrawer(original=null){
 returnFocus=document.activeElement;const r=original||{id:0,version:0,product_id:0,effective_date:localDate(),vat_rate:data.settings.retail_vat_rate??15};
 const previous=original&&drafts.get(key(original));drawerDraft=previous?{...previous,body:{...previous.body},row:{...previous.row},revision:0,pending:false,busy:false}:{original:r,row:{...r},body:bodyFor(r),revision:0,pending:false,busy:false,error:''};
 drawerBaseline={...drawerDraft.body};form.reset();$('[data-rp-product-search]').value=r.product_name||'';$('[data-rp-product-results]').innerHTML='';$('[data-rp-discard]').hidden=true;
 $('#retailPriceDrawerTitle').textContent=r.id?'Edit Product Pricing':'Add Product Pricing';drawer.inert=false;drawer.setAttribute('aria-hidden','false');$('[data-rp-backdrop]').hidden=false;document.body.classList.add('retail-pricing-panel-open');drawerControls();$('[data-rp-product-search]').focus();
 $('[data-rp-history]').textContent=r.id?'Loading history…':'New pricing record; no saved history.';
 if(r.id){const id=r.id;try{const h=await request('history',{query:'&id='+id});if(drawerDraft?.original.id!==id)return;$('[data-rp-history]').innerHTML=h.versions.map(v=>'<details><summary>Version '+esc(v.version_no)+' · '+esc(v.effective_date)+' · '+fmt(v.selling_price_inc_vat)+' · '+esc(v.created_by_name)+'</summary><p>Recorded '+esc(v.created_at)+' · Landed/base '+fmt(v.landed_cost_per_base)+' · Packaging '+fmt(v.packaging_cost_ex_vat)+'</p><pre>'+esc(JSON.stringify(JSON.parse(v.source_json||'{}'),null,2))+'</pre></details>').join('')||'No saved versions.'}catch(e){$('[data-rp-history]').textContent=e.message}}
 if(r.sheet_key){request('sheet-history',{query:'&row_key='+encodeURIComponent(r.sheet_key)}).then(h=>{if(drawerDraft?.original!==r)return;const section=document.createElement('section');section.innerHTML='<h4>Internal worksheet revisions</h4>'+h.events.slice().reverse().map(v=>'<p>Revision '+esc(v.revision)+' · '+esc(v.at)+' · Working price '+fmt(v.body.selling_price_inc_vat)+' · '+esc(v.state)+'</p>').join('');$('[data-rp-history]').append(section);}).catch(e=>toast(e.message,true));}
}
function closeDrawer(force=false){if(drawerDraft?.busy)return;if(drawerHasChanges()&&!force){$('[data-rp-discard]').hidden=false;return}if(drawerDraft)drawerDraft.revision++;drawerDraft=null;drawerBaseline=null;renderSaveSummary();drawer.inert=true;drawer.setAttribute('aria-hidden','true');$('[data-rp-backdrop]').hidden=true;document.body.classList.remove('retail-pricing-panel-open');returnFocus?.focus()}
if(mode==='pricing'){
 $('[data-rp-product-search]').addEventListener('input',e=>{const q=e.target.value.toLowerCase();$('[data-rp-product-results]').innerHTML=data.products.filter(p=>[p.product_name,p.short_code,p.product_category,p.supplier_references].join(' ').toLowerCase().includes(q)).slice(0,30).map(p=>'<button type="button" data-product="'+p.id+'">'+esc(p.product_name)+' · '+esc(p.short_code)+'</button>').join('')||'No existing products match.'});
 $('[data-rp-product-results]').addEventListener('click',async e=>{const button=e.target.closest('[data-product]');if(!button)return;const p=data.products.find(p=>String(p.id)===button.dataset.product),fresh=freshProduct(p.id);drawerDraft={original:fresh,row:{...fresh},body:bodyFor(fresh),revision:0,error:''};$('[data-rp-product-search]').value=p.product_name;$('[data-rp-product-results]').innerHTML='';await preview(drawerDraft);drawerControls()});
 $('[data-rp-website-search]').addEventListener('input',e=>{const q=e.target.value.toLowerCase(),s=form.elements.website_key,v=s.value;s.innerHTML='<option value="">Not matched</option>'+options(data.website.filter(w=>[w.product_name,w.variation_name,w.sku,w.attributes].join(' ').toLowerCase().includes(q)||w.product_id+':'+w.variation_id===v),w=>w.product_id+':'+w.variation_id,w=>[w.product_name,w.variation_name,w.sku,fmt(w.active_price_inc_vat)].join(' · '));s.value=v;themeSelects(drawer)});
 form.addEventListener('input',e=>{if(!drawerDraft||!e.target.name)return;drawerDraft.requestId=null;drawerDraft.body[e.target.name]=e.target.type==='checkbox'?e.target.checked:e.target.value;if(e.target.name==='selling_price_inc_vat')setWorkingPrice(drawerDraft.body,e.target.value,drawerBaseline);calculateDraft(drawerDraft);fillDrawer()});
 form.addEventListener('change',async e=>{if(!drawerDraft||!e.target.name)return;const d=drawerDraft;d.requestId=null;d.body[e.target.name]=e.target.type==='checkbox'?e.target.checked:e.target.value;if(e.target.name==='selling_price_inc_vat')setWorkingPrice(d.body,e.target.value,drawerBaseline);
 if(e.target.name==='size_conversion_id'){const existing=await changeSize(d,e.target.value);if(existing){openDrawer(existing);return}}
 else{if(e.target.name==='website_key')d.body.website_confirmed=false;if(e.target.name==='packaging_mode')d.body.packaging_confirmed=false;await preview(d)}
 if(drawerDraft===d)drawerControls();
 });
 form.addEventListener('submit',async e=>{e.preventDefault();const d=drawerDraft;if(!d)return;try{await saveDraft(d);drafts.delete(key(d.original));localRows.delete(key(d.original));closeDrawer(true);await loadPricing();toast('Pricing saved. Website prices unchanged.')}catch(x){d.error=x.message;fillDrawer()}});
 $$('[data-rp-close]').forEach(b=>b.onclick=()=>closeDrawer());$('[data-rp-backdrop]').onclick=()=>closeDrawer();$('[data-rp-discard-confirm]').onclick=()=>closeDrawer(true);$('[data-rp-keep]').onclick=()=>{$('[data-rp-discard]').hidden=true};
 document.addEventListener('keydown',e=>{if(drawer.getAttribute('aria-hidden')!=='false')return;if(e.key==='Escape')closeDrawer();if(e.key==='Tab'){const focusable=$$('button,input,select,a[href]',drawer).filter(n=>!n.disabled&&n.getClientRects().length);const first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
 // Retire the old shared-header entry point; the only primary creation controls live on the sheet.
 $$('[data-rp-add]').filter(button=>!root.contains(button)).forEach(button=>button.remove());
 $$('[data-rp-add]',root).forEach(button=>button.addEventListener('click',()=>addSheetRow()));
 $('[data-rp-sync]')?.addEventListener('click',syncWebsite);
 $('[data-rp-refresh]').addEventListener('click',async()=>{await loadPricing();await Promise.all([...drafts.values()].filter(d=>hasPendingEdit(d)&&!d.busy&&!d.inflight&&!d.error).map(async d=>{await preview(d);queueSave(rowElement(key(d.original)),d)}));renderPricing();toast('Source previews refreshed; selling-price drafts preserved. Review the updated costs before saving.')});
 const filters=$('[data-rp-filters]'),applyFilters=()=>{clearTimeout(searchTimer);sheetPage=0;renderPricing()};filters.addEventListener('submit',e=>e.preventDefault());filters.addEventListener('input',e=>{if(e.target.name!=='q')return;clearTimeout(searchTimer);searchTimer=setTimeout(applyFilters,250)});filters.addEventListener('change',e=>{if(e.target.matches('select'))applyFilters()});filters.addEventListener('reset',()=>{clearTimeout(searchTimer);setTimeout(()=>{$$('select',filters).forEach(select=>select.dispatchEvent(new Event('change')));applyFilters()})});
 $('[data-rp-prev]').onclick=()=>{if(sheetPage>0){sheetPage--;renderPricing()}};$('[data-rp-next]').onclick=()=>{if(sheetPage+1<pricingPages().length){sheetPage++;renderPricing()}};
 $('[data-rp-more]').onclick=e=>{const open=filters.classList.toggle('is-expanded');e.currentTarget.setAttribute('aria-expanded',String(open))};
 window.addEventListener('beforeunload',e=>{drafts.forEach(d=>{if(priceSignature(d.body)!==d.ack)retainPending(d)});if(pendingCount()||drawerHasChanges()){e.preventDefault();e.returnValue=''}});
 window.addEventListener('online',()=>drafts.forEach(d=>{d.error='';commitRow(key(d.original),true)}));
 loadPricing();
}else loadReport();

const exportColumns=[['Product Name','product_name'],['Short Code','short_code'],['Category','category'],['Size / Variation','size_label'],['Contents Cost / Size','product_cost_per_unit'],['Packaging / Size','packaging_cost_ex_vat'],['Final Cost / Unit','total_cost_ex_vat'],['Selling Price Incl. VAT','selling_price_inc_vat'],['Price Excl. VAT','selling_price_ex_vat'],['Gross Profit / Unit','profit_per_unit'],['Gross Profit %','margin_percent'],['WooCommerce Variation','website_name'],['Website Qty','website_stock_quantity'],['Total Stock Cost','stock_cost'],['Website Retail Value','retail_value'],['Projected Gross Profit','projected_profit'],['Pricing Status','status'],['Website Status','website_status'],['Cost Source Date','cost_date'],['Website Sync','website_sync_at'],['Draft State','draft_state']];
function exportSheet(type){
 const rows=filteredRows().map(r=>({...drafts.get(key(r))?.row||r,draft_state:drafts.has(key(r))?'Unsaved preview':'Saved / source preview'}));
 const cells=[exportColumns.map(c=>c[0]),...rows.map(r=>exportColumns.map(c=>r[c[1]]??''))];
 let text,mime,ext;
 if(type==='csv'){text='\uFEFF'+cells.map(row=>row.map(v=>'"'+String(typeof v==='string'&&/^[=+@\t\r-]/.test(v)?"'"+v:v).replaceAll('"','""')+'"').join(',')).join('\r\n');mime='text/csv;charset=utf-8';ext='csv'}
 else{text='<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Product Pricing"><Table>'+cells.map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="'+(typeof v==='number'?'Number':'String')+'">'+esc(v)+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet></Workbook>';mime='application/vnd.ms-excel';ext='xml'}
 const url=URL.createObjectURL(new Blob([text],{type:mime})),a=document.createElement('a');a.href=url;a.download='product-pricing-'+localDate()+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$$('[data-rp-export]').forEach(b=>b.addEventListener('click',()=>exportSheet(b.dataset.rpExport)));

})();

