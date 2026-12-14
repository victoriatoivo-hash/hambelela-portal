// Read the stored charge breakdown, including quotes from before split freight.
function readQuote(raw){
 const q=unpack(raw)
 const p=q.recorded
 if(!Number.isFinite(p.goods))p.goods=q.service==='goods'?cents(raw.total-raw.shippingTotal):0
 if(!Number.isFinite(p.goods))p.goods=0
 if(raw.totalWeight>0)p.kg=p.weight=+raw.totalWeight
 if(!q.compatible){
  if(!raw.rateSnapshot)q.rates={...storedRates(accountSettings),fee:raw.alipay?.mode||'freight'}
  const a=raw.alipay
  p.admin=raw.admin!=null?cents(raw.admin):null
  p.cn=a?.china_cents??null
  p.na=a?.nam_cents??null
  p.fee=a?.cents||0
  p.shipping=p.total-p.goods
  p.combined=p.cn==null||p.na==null||p.admin==null||p.cn+p.na+p.admin+p.fee!==p.shipping
  q.items.forEach((i,k)=>{
   const x=raw.items[k]
   if(!i.weight&&x.totalWeight){i.weight=x.totalWeight;i.weightType='line'}
   if(i.price===''&&x.totalItemCny!=null){i.price=x.totalItemCny;i.priceType='line'}
  })
 }
 return q
}
function savedQuotePayload(o){
 const raw=o.raw,p=price(o.q)
 if(!(p.weight>0)||p.admin==null||!Number.isFinite(p.admin)||p.shipping<p.admin||!raw.reference)return null
 const data={customer:raw.customer,phone:raw.phone||'',weight:p.weight.toFixed(3),
  service_type:o.q.service==='delivery'?'delivery_only':'goods_delivery',
  products:decimal(p.goods),admin:decimal(p.admin),items:o.q.items.map(i=>({name:i.name,quantity:i.qty}))}
 if(raw.alipay){
  if(p.combined)return null
  Object.assign(data,{freight_china_sa:decimal(p.cn),freight_sa_nam:decimal(p.na),alipay_mode:raw.alipay.mode})
 }else{data.freight=decimal(p.shipping-p.admin);data.legacy_quote_pricing=true}
 return data
}
function documentView(o,kind){
 const invoice=kind==='Invoice',q=invoice?o.invoice:o.q,i=o.original
 const code=invoice?inv(o):ref(o),p=price(q)
 const balanceDue=invoice?balance(o):0
 const tag=invoice?pill(balanceDue>0?'Payment due':'Paid',balanceDue>0?'honey':'mint'):pill(o.invoice?'Invoiced':'Quote','lilac')
 const meta=invoice?[i.revision?'Revision '+i.revision:'',i.source_reference?'Quote '+ref(o):''].filter(Boolean).join(' · '):'Valid for '+(o.raw.validDays??3)+' day(s)'
 const bank=invoice&&i.bank?'<section class="bank"><h3>Banking details</h3>'+invoiceBankLines(i).map(s=>'<small>'+e(s)+'</small>').join('')+'</section>':''
 const lines=invoice?i.items.map(x=>'<div class="line">'+ico('Package','honey')+'<div class="grow"><b>'+e(x.name)+'</b><small>Qty · '+e(x.quantity)+'</small></div>'+(Number.isInteger(x.amount_cents)?'<b>'+money(x.amount_cents)+'</b>':'')+'</div>').join(''):itemRows(q)
 const totals=invoice?details([...invoiceCharges(i).map(([label,value])=>[label,money(value)]),['Invoice total · '+kg(p.weight),money(p.total),'total']]):amountRows(q)
 const summary=invoice?details([...(storage(o)?[['Storage',money(storage(o))]]:[]),['Paid',money(paid(o))],[balanceDue<0?'Credit':'Balance',money(Math.abs(balanceDue)),'total']]):''
 const act=(a,t,cls='btn')=>btn(a+':'+o.id+':'+kind,t,'',cls)
 show(kind+' · '+code,`<div class="pad stack document">
 <section class="docTitle">${wave}<div class="between">${brand}${tag}</div>
 <h2>${kind} · ${code}</h2><small>${date(invoice?o.issued:o.created,true)} · ${service(q)}</small><small>${e(meta)}</small></section>
 <div><small>${invoice?'Bill to':'Prepared for'}</small><h3>${e(q.name)}</h3><small>${e(q.phone)}</small></div>
 <div>${lines}</div>${totals}${summary}${bank}
 <small>${e(invoice?i.vat_note:o.raw.disclaimer||accountSettings.disclaimer||defaultTerms)}</small>
 <div class="actions">${act('pdf','Download PDF')}${act('share','Share PDF')}${btn('print','Print','Printer')}</div>
 <small role="alert" id="pdfError"></small></div>
 <div class="bar actions">${btn('go:order/'+o.id,'Open order')}${invoice||!o.invoice?act('edit','Edit '+kind.toLowerCase()):act('docInvoice','View invoice','btn yellow')}${!o.invoice?act('issue','Issue invoice','btn yellow'):invoice&&balanceDue>0?act('pay','Record payment','btn yellow'):''}</div>`,true)
}
async function exportDocument(o,kind,share){
 try{
  const invoice=kind==='Invoice',name=(invoice?o.number:o.reference)+'.pdf'
  const pdf=invoice?invoicePdf(o.original):makePdf({...o.raw,validDays:o.raw.validDays??3,disclaimer:o.raw.disclaimer||accountSettings.disclaimer||defaultTerms})
  if(share&&navigator.share){
   const files=[new File([pdf.output('blob')],name,{type:'application/pdf'})]
   if(navigator.canShare?.({files})){await navigator.share({title:name,files});return}
  }
  pdf.save(name)
 }catch(err){
  if(err.name!=='AbortError'){if(!$('#pdfError'))documentView(o,kind);$('#pdfError').textContent='Could not create the PDF. Try Print to save a copy.'}
 }
}
function editRecordedInvoice(o){
 const i=o.original,known=i.alipay_mode&&Number.isInteger(i.freight_china_sa_cents)&&Number.isInteger(i.freight_sa_nam_cents)
 const only=i.service_type==='delivery_only'||(!i.service_type&&!i.products_cents)
 const priced=!only&&i.items.every(x=>Number.isInteger(x.amount_cents))
 const fixed=o.existing||o.parcels.length>0
 const fees=known?num('China to South Africa (N$)','china',decimal(i.freight_china_sa_cents))+num('South Africa to Namibia (N$)','nam',decimal(i.freight_sa_nam_cents))+sel('Payment fees','fee',i.alipay_mode,[['freight','3% freight'],...(only?[]:[['both','3% freight + 2% goods']])]):'<p class="full">This invoice has no separate payment fee. To revise its charges, enter both freight amounts before fees.</p>'+num('China to South Africa (N$)','china','')+num('South Africa to Namibia (N$)','nam','')
 const rows=i.items.map((x,k)=>'<div class="fields formbox">'+field('Item','item'+k,x.name,'text',fixed?'readonly':'required','full')+field('Quantity','qty'+k,x.quantity,'number',fixed?'readonly':'required min="1" step="1"')+(priced?num('Line total (N$)','amount'+k,decimal(x.amount_cents)):'')+'</div>').join('')
 const f=form('Edit invoice '+inv(o),`
 <div class="note honey">This invoice has no matching calculator breakdown. Its saved total is ${money(i.total_cents)}.</div>
 ${field('Billing name','customer',i.customer)}${field('Phone','phone',i.phone||'','tel','')}
 ${rows}<div class="fields">${num('Total weight (kg)','weight',i.weight,.001,.001)}
 ${!priced&&!only?num('Goods subtotal (N$)','products',decimal(i.products_cents)):''}${fees}
 ${num('Administration (N$)','admin',decimal(i.admin_cents))}</div><div id="charges"></div>`,'Save changes',v=>{
  const {p,lines}=calculate(v)
  if((fixed||o.payments.length)&&p.total!==i.total_cents)return fail('A payment or shipment is linked. Keep the original invoice total.')
  const input={action:'invoice_update',invoice_id:i.id,revision:i.revision||0,request_id:crypto.randomUUID(),
   customer:v.customer.trim(),phone:v.phone.trim(),weight:p.weight.toFixed(3),service_type:only?'delivery_only':'goods_delivery',
   products:decimal(p.goods),freight_china_sa:decimal(p.cn),freight_sa_nam:decimal(p.na),admin:decimal(p.admin),alipay_mode:v.fee||'freight',items:lines}
  save('Invoice revised','order/'+o.id,()=>request('/api.php',input))
 },true,btn('rename:'+o.id,'Save name only'))
 function calculate(v){
  const lines=i.items.map((x,k)=>({name:v['item'+k],quantity:+v['qty'+k],...(priced?{amount:v['amount'+k]}:{})}))
  const goods=priced?sum(lines,x=>cents(x.amount)):cents(v.products||0),cn=cents(v.china),na=cents(v.nam),admin=cents(v.admin)
  const fee=Math.round(cn*.03)+(v.fee==='both'?Math.round(goods*.02):0)
  return {lines,p:{weight:+v.weight,goods,cn,na,admin,fee,total:goods+cn+na+fee+admin}}
 }
 f.oninput=()=>{
  const v=Object.fromEntries(new FormData(f))
  $('#charges').innerHTML=v.china&&v.nam?amountRows({recorded:calculate(v).p}):amountRows(o.invoice)
 }
 f.oninput()
}

function bankSettings(){
 const bank=db.bank
 form('Invoice banking details',`<small>Changes apply to future invoices. Issued invoices keep their original details.</small>
 ${field('Bank','bank',bank.bank)}${field('Account name','account_name',bank.account_name)}
 ${field('Account number','account_number',bank.account_number,'text','required inputmode="numeric" pattern="[0-9]{6,30}"')}
 ${field('Branch code','branch_code',bank.branch_code,'text','required inputmode="numeric" pattern="[0-9]{3,10}"')}`,
 'Save details',v=>save('Banking details saved','',()=>request('/api.php',{action:'invoice_bank_save',...v})))
}
function quoteSettings(){
 const s=accountSettings
 form('Quote settings',`<small>These defaults apply to new quotes.</small>
 ${field('Reference prefix','quotePrefix',s.quotePrefix||'MIV','text','required maxlength="8" pattern="[a-zA-Z0-9]+"')}
 ${num('Valid for (days)','validDays',s.validDays??3,1,1)}
 <label>Quote terms<textarea name="disclaimer" rows="5" required>${e(s.disclaimer||defaultTerms)}</textarea></label>`,
 'Save settings',v=>save('Quote settings saved','',()=>saveRates({...v,validDays:+v.validDays})))
}
async function extractItem(input,apply){
 const file=input.files[0]
 if(!file)return
 const result=$('#importNote'),body=new FormData()
 body.append('image',file)
 input.disabled=true
 result.textContent='Reading product details…'
 try{
  const response=await fetch('/extract.php',{method:'POST',headers:{'X-MIV-CSRF':token},credentials:'same-origin',body})
  const {ok,data:d,message}=await response.json()
  if(!ok||!d)throw Error(message||'Could not read this image.')
  if(!sheet.open||!input.isConnected)return
  result.textContent=['Review the first item before saving.',...(d.needs_review||[])].join(' ')
  apply({name:d.product_name||'',qty:d.quantity||1,weight:d.weight_kg??'',weightType:d.weight_type==='unit'?'unit':'line',price:d.price_cny??'',priceType:d.price_type==='total'?'line':'unit',cargo:d.cargo_type==='battery'?'battery':'normal',source:d.weight_source==='visual_estimate'?'AI Estimated':'Supplier/App Weight'})
 }catch(err){result.textContent=err.message}
 finally{input.value='';input.disabled=false}
}
