// Join by the same owner-scoped reference as the payment ledger. A customer
// can place several unrelated orders with the same name and phone number.
function populateOrderDetails(orders,state,deleted){
 const byRef=new Map()
 for(const o of orders){
  if(!byRef.has(o.reference))byRef.set(o.reference,[])
  byRef.get(o.reference).push(o)
 }
 for(const row of state.orderDetails||[]){
  const reference=row.quote_reference, matches=byRef.get(reference)||[]
  const invoices=matches.filter(x=>x.invoice)
  if(invoices.length>1||(!invoices.length&&matches.length>1))continue
  let o=invoices[0]||matches[0]
  const snapshot=state.orders[row.snapshot]
  let source=snapshot&&(!snapshot.reference||snapshot.reference===reference)&&!deleted.has('quote:'+snapshot.id)?snapshot:{}
  const accepted=row.accepted_at?dateTime(row.accepted_at.replace(' ','T')+'Z'):''
  if(!o){
   if(snapshot?.id&&deleted.has('quote:'+snapshot.id))continue
   // An accepted order can predate both the synced quote and invoice systems.
   const lines=Array.isArray(source.items)?source.items.filter(i=>i&&typeof i.name==='string'&&Number(i.quantity)>0):[]
   source={...source,items:lines}
   const q=readQuote({...source,customer:row.customer_name||source.customer,phone:row.phone||source.phone,
    quoteType:source.quoteType||(+row.products_total?'goods_delivery':'delivery_only'),items:lines,
    totalWeight:row.total_weight,itemsNad:row.products_total,shippingTotal:row.shipping_total,total:row.total_amount})
   o={id:'saved'+row.id,reference,savedOnly:true,q,created:accepted,payments:[],parcels:[],log:[],routes:[]}
   orders.push(o)
  }
  o.savedOrder={...row,accepted,source}
  // Issued invoices already have receipts grouped by request, with verified
  // payments and storage credits. Never add the component rows to those.
  if(!o.invoice)o.payments=row.payments.map(p=>({
   at:String(p.paid_at).replace(' ','T').slice(0,16),amt:cents(p.amount),
   method:[p.component==='products'?'Goods':'Shipping',p.payment_method,p.note].filter(Boolean).join(' · ')
  }))
 }
}
const billingPhone=o=>doc(o).phone||o.savedOrder?.phone||o.q?.phone||o.savedOrder?.source.phone||''
function savedStage(o){
 const s=o.savedOrder.order_stage
 return ({ordered_china:'Ordered in China',china_warehouse:'At China warehouse',in_transit_sa:'To South Africa',
  in_south_africa:'In South Africa',in_transit_namibia:'To Namibia',ready:'Ready for collection'})[s]||
  s.charAt(0).toUpperCase()+s.slice(1).replaceAll('_',' ')
}
function orderPreview(o){
 const first=items(o)[0],weight=price(doc(o)).weight
 return '<small>'+[first?e(first.name)+(items(o).length>1?' +'+(items(o).length-1):''):'',
  first?totalQty(o)+(totalQty(o)===1?' unit':' units'):'',weight>0?kg(+weight):''].filter(Boolean).join(' · ')+'</small>'
}
function orderFacts(o){
 const row=o.savedOrder,c=contact(o),q=doc(o),p=price(q)
 const facts=[['Order reference',ref(o)]]
 if(row?.accepted)facts.push(['Order recorded',dt(row.accepted)])
 if(o.issued)facts.push(['Invoice issued',date(o.issued,true)])
 if(row?.payment_plan)facts.push(['Payment plan',e(({full:'Pay in full',split:'Goods now, shipping on arrival',custom:'Custom payment'})[row.payment_plan]||row.payment_plan)])
 if(row&&(!o.invoice||!o.ordered&&!o.existing))facts.push(['Saved order stage',e(savedStage(o))])
 if(o.ordered)facts.push(['Supplier order',dt(o.ordered)])
 if(o.supplier)facts.push(['Supplier reference',e(o.supplier)])
 if(c.name!==q.name||c.phone!==billingPhone(o))facts.push(['Delivery contact',e([c.name,c.phone].filter(Boolean).join(' · '))])
 if(c.address)facts.push(['Delivery details',e(c.address)])
 if(p.weight>0)facts.push(['Total weight',kg(+p.weight)])
 return panel('Order details',details(facts),o.invoice?btn('contact:'+o.id,'Edit delivery','Pencil','link'):'')
}
function lineInfo(o,i,k){
 // Only use quoted specifications when both sides identify a single line.
 if(!o.invoice||o.invoice.compatible){
  const raw=o.savedOnly?o.savedOrder.source.items[k]:o.raw?.items[k]
  return o.invoice?i:{...i,cargo:raw?.cargo}
 }
 const same=x=>x?.name===i.name&&Number(x.quantity??x.qty)===i.qty
 const snapshot=o.original.pricing_snapshot?.items
 if(Array.isArray(snapshot)&&snapshot.length===items(o).length&&snapshot.every((x,n)=>x?.name===items(o)[n].name&&x.qty===items(o)[n].qty))return snapshot[k]
 if(items(o).filter(same).length!==1)return {}
 for(const source of [o.savedOrder?.source.items,o.raw?.items]){
  if(!Array.isArray(source))continue
  const matches=source.filter(same)
  if(matches.length!==1)continue
  const x=matches[0]
  if(x.weight||x.totalWeight||x.cargo||x.source||x.price!=null||x.totalItemCny!=null)return {...x,quoted:true}
 }
 return {}
}
function orderProducts(o){
 const lines=items(o).map((i,k)=>{
  const x=lineInfo(o,i,k),charge=o.original?.items[k]?.amount_cents
  const w=Number(x.totalWeight)||x.weight*(x.weightType==='unit'?i.qty:1)
  const cn=x.totalItemCny??(x.price!==''&&x.price!=null?x.price*(x.priceType==='unit'?i.qty:1):null)
  const specs=[w>0?kg(w):'',x.cargo==='battery'?'Battery':x.cargo==='normal'?'Standard':'',
   doc(o).service==='goods'&&cn!=null&&Number.isFinite(+cn)?'¥ '+Number(cn).toFixed(2):'',
   x.source&&x.source!=='Manually Entered'?e(x.source):''].filter(Boolean)
  const l=o.receiving?.lines[k],notes=[]
  let sent=null
  if(o.existing&&l&&l.name===i.name&&l.qty===i.qty){
   if(o.receiving.dispatch?.pending!=null)sent=o.receiving.dispatch.sent[l.key]||0
   if(l.received||l.allocated)notes.push(l.received+' received · '+l.allocated+' assigned')
   for(const r of o.routes){
    const content=r.contents.find(x=>x.key===l.key)
    if(!content)continue
    const status=expectedShip(r)||(canPack(r)?'Not yet shipped':routeStatus(r))
    notes.push(e(r.label)+(l.qty>1?' ('+content.qty+')':'')+' · '+e(status)+(r.times[r.stage]&&!canPack(r)?' · '+dt(eventTime(r.times[r.stage])):''))
   }
   for(const r of l.receipts)notes.push(date(r.day)+' · '+r.qty+' received'+(r.note?' · '+e(r.note):''))
  }else if(o.parcels.length){
   notes.push(received(o,k)+' of '+i.qty+' received')
   sent=sum(o.parcels,p=>stage(p)>=1?p.qty[k]||0:0)
  }
  return `<div class="line">${ico('Package','honey')}<div class="grow"><b>${e(i.qty)} × ${e(i.name)}</b>
   ${specs.length?'<small>'+(x.quoted?'Quoted · ':'')+specs.join(' · ')+'</small>':''}
   ${notes.map(t=>'<small>'+t+'</small>').join('')}
   ${sent==null||o.existing&&sent===i.qty?'':pill(sent===i.qty?'Shipped':(sent?sent+' shipped · ':'')+(i.qty-sent)+' not yet shipped',sent===i.qty?'mint':'honey')}</div>${Number.isInteger(charge)?'<b>'+money(charge)+'</b>':''}</div>`
 }).join('')
 return lines||empty('No item breakdown on this record','Package')
}
function orderCharges(o){
 const p=price(doc(o)),row=o.savedOrder
 const charges=o.invoice?invoiceCharges(o.original):[['Goods',p.goods],['Shipping and fees',p.total-p.goods]]
 const rows=charges.map(([label,value])=>[e(label),money(value)])
 if(row?.payment_plan==='split'&&p.goods===cents(row.products_total)&&p.total===cents(row.total_amount)&&paid(o)===sum(row.payments,v=>cents(v.amount))){
  const paidFor=type=>sum(row.payments.filter(v=>v.component===type),v=>cents(v.amount))
  rows.push(['Goods outstanding',money(Math.max(0,p.goods-paidFor('products')))],['Shipping outstanding',money(Math.max(0,p.total-p.goods-paidFor('shipping')))])
 }
 return rows
}
function parcelDetails(o,r){
 const contents=(r.contents||[]).map(x=>e(x.qty)+' × '+e(x.name)).join(', ')
 const photos=(r.photos||[]).map((x,k)=>`<a class="link" href="/shipments.php?id=${Number(o.original.id)}&amp;photo=${Number(x.id)}" target="_blank" rel="noopener">Photo ${k+1} · ${date(x.day)}</a>`).join('')
 const notes=(r.notes||[]).map(x=>'<small>'+date(x.day)+' · '+e(x.note)+'</small>').join('')
 return (contents?'<b>'+contents+'</b>':'')+(photos?'<div class="actions">'+photos+'</div>':'')+
  (notes?'<details><summary>Parcel notes · '+r.notes.length+'</summary>'+notes+'</details>':'')
}
