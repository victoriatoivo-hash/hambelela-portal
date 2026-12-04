                  entries.forEach(function(entry){
                    var row=D.createElement('div');
                    row.style.cssText='display:flex;align-items:center;justify-content:space-between;padding:8px 12px;cursor:pointer;border-bottom:1px solid #f5f5f5;font-size:12px;';
                    row.onmouseenter=function(){this.style.background='#f0fdf4';};
                    row.onmouseleave=function(){this.style.background='';};
                    var nm=D.createElement('span'); nm.textContent=entry.name;
                    var pr=D.createElement('span');
                    pr.style.cssText='color:#6b7280;font-weight:600;margin-left:8px;white-space:nowrap;';
                    pr.textContent=fmt(entry.price);
                    row.appendChild(nm); row.appendChild(pr);
                    row.onclick=function(){
                      var existing=editItems.find(function(i){
                        return !i.custom_size&&i.id===entry.id&&i.variation_id===entry.variation_id;
                      });
                      if(existing){existing.qty++;existing.line_total=existing.price*existing.qty;}
                      else{editItems.push({id:entry.id,variation_id:entry.variation_id,
                        name:entry.name,qty:1,price:entry.price,line_total:entry.price});}
                      vals._itemsModified=true;
                      srchInp.value='';
                      srchResults.style.display='none';
                      srchResults.innerHTML='';
                      renderItems();
                    };
                    srchResults.appendChild(row);
                  });
                });
              }
              srchResults.style.display='block';
            },200);
          });

          addSection.appendChild(addLabel);
          addSection.appendChild(srchInp);
          addSection.appendChild(srchResults);

          // Store editItems reference AND a flag that's only set true when user makes changes
          vals._editItems=editItems;
          vals._itemsModified=false; // only true if user adds/removes/changes qty

          var wrap=D.createElement('div');
          wrap.appendChild(itemsWrap);
          wrap.appendChild(addSection);
          return wrap;
        })(),
      ]),
    ]),

    // ── Row 2: Customer details ──
    el('p',{cls:'hform-section'},['Customer Details']),
    el('div',{cls:'hdetail-grid',style:{marginBottom:'12px'}},[
      el('div',{},[
        frow([inp('First Name','first_name'),inp('Last Name','last_name')]),
        inp('Mobile Number','phone','tel'),
        inp('Email Address','email','email'),
      ]),
      el('div',{},[
        inp('Address Line 1','address_1'),
        inp('Address Line 2','address_2'),
        frow([inp('City','city'),inp('Postcode','postcode')]),
      ]),
    ]),

    // ── Row 3: Shipping method + Coupon + Note ──
    el('p',{cls:'hform-section'},['Shipping, Coupon & Notes']),
    el('div',{cls:'hdetail-grid',style:{marginBottom:'14px'}},[
      el('div',{},[
        el('label',{cls:'hlbl'},['Shipping Method']),
        shipSelEl,
        (function(){
          var di=el('input',{cls:'hinp',type:'number',step:'0.01',min:'0',value:String(vals.discount||0)});
          di.addEventListener('input',function(){vals.discount=this.value;if(vals._renderEditItems)vals._renderEditItems();});
          di.addEventListener('keydown',function(e){e.stopPropagation();});
          return el('div',{cls:'hfield'},[el('label',{cls:'hlbl'},['Discount Amount']),di]);
        })(),
        el('div',{style:{marginTop:'10px'}},[
          inp('Coupon Code (optional)','coupon'),
        ]),
      ]),
      el('div',{},[
        el('label',{cls:'hlbl'},['Internal Note (optional)']),
        (function(){
          var ta=D.createElement('textarea');
          ta.className='hinp'; ta.rows=4;
          ta.style.cssText='width:100%;resize:vertical;font-family:inherit;';
          ta.placeholder='Add a note to this order…';
          ta.addEventListener('input',function(){vals.note=this.value;});
          ta.addEventListener('keydown',function(e){e.stopPropagation();});
          return ta;
        })(),
      ]),
    ]),

    // ── Actions ──
    el('div',{style:{display:'flex',gap:'8px',flexWrap:'wrap'}},[
      el('button',{cls:'hbtn hbtn-primary',onClick:function(){saveOrderEdits(o,vals);}},['Save All Changes']),
      el('button',{cls:'hbtn',onClick:closeModal},['Cancel']),
    ]),
  ]);
  openModal('Edit Order #'+o.number,body,'lg');
}

function saveOrderEdits(o,vals){
  if(vals._itemsModified&&(!vals._editItems||!vals._editItems.length)){toast('Keep at least one product on the order before saving.','err');return;}

  var payload={
    status:               vals.status,
    billing_address:{
      first_name: vals.first_name,
      last_name:  vals.last_name,
      email:      cleanCustomerEmail(vals.email),
      phone:      vals.phone||'Walk-in-Customer',
      address_1:  vals.address_1,
      address_2:  vals.address_2,
      city:       vals.city,
      state:      vals.state,
      postcode:   vals.postcode,
      country:    'NA',
    },
  };
  try{var payment=vals._paymentEditor.read();if(payment)Object.assign(payload,payment);}catch(e){toast(e.message,'err');return;}
  if(vals.ship_title!==((o.shipping&&o.shipping[0])?o.shipping[0].title:'')){
    payload.shipping_title=vals.ship_title;
    var shipOpt=S.shipOptions.find(function(s){return s.title===vals.ship_title;});
    if(shipOpt) payload.shipping_cost=parseFloat(shipOpt.cost)||0;
  }
  if(Number(vals.discount)!==Number(o.discount_total||0))payload.discount=parseFloat(vals.discount)||0;
  if(vals.coupon)       payload.coupon_code=vals.coupon;
  if(vals.note)         payload.note=vals.note;
  // ONLY include items if user actually changed them (add/remove/qty)
  // This prevents WooCommerce from recalculating prices when only
  // changing payment method, customer, status or delivery
  if(vals._editItems && vals._itemsModified){
    payload.items=vals._editItems.map(function(i){
      return {id:i.variation_id||i.id, product_id:i.id, variation_id:i.variation_id||0,
              qty:i.qty, price:i.price, name:i.name, line_item_id:i.line_item_id||0, custom_size:!!i.custom_size, stock_units:i.stock_units||1};
    });
  }

  api('/orders/'+o.id,{method:'PUT',body:JSON.stringify(payload)}).then(function(r){
    if(r.success){
      o.status=vals.status;
      o.payment_method=r.payment_method;
      o.payment_title=r.payment_title;
      o.payment_split=r.payment_split;
      if(!o.billing) o.billing={};
      o.billing.first_name=vals.first_name;
      o.billing.last_name=vals.last_name;
      o.billing.email=cleanCustomerEmail(vals.email);
      o.billing.phone=vals.phone||'Walk-in-Customer';
      o.billing.address_1=vals.address_1;
      o.billing.city=vals.city;
      // Update local shipping from response
      if(r.shipping&&r.shipping.length){
        o.shipping=r.shipping;
        o.shipping_total=r.shipping_total;
      }
      // Update local items from API response (authoritative, VAT-inclusive prices)
      if(r.items){
        o.items=r.items;
      }
      if(r.total) o.total=r.total;
      if(r.total_tax!==undefined) o.total_tax=r.total_tax;
      if(r.discount_total!==undefined) o.discount_total=r.discount_total;
      closeModal();
      toast('Order #'+o.number+' saved','ok');
      var tbody=D.getElementById('horders-tbody');
      if(tbody)renderOrdersRows(tbody,S.ordQ,S.ordPayF);
    } else {toast(r.error||'Save failed','err');}
  }).catch(function(e){toast('Error: '+e.message,'err');});
}
function printInvoice(o){
  if(o&&o.id && !(window.hposStaffIdentity && !window.hposStaffIdentity.owner)){
    window.open(API+'/documents/'+encodeURIComponent(o.id)+'/invoice?mode=print&_wpnonce='+encodeURIComponent(NK),'_blank','noopener,width=820,height=960');
    return;
  }
  var b=o.billing||{};
  var sh=o.shipping_address||b;
  var dateStr=fdateOnly(o.date);
  var logoUrl=CFG.logo_url||'';
  var pmLabel=(o.payment_title||o.payment_method||'').toUpperCase();

  function addrLines(a){
    var out=[];
    var nm=((a.first_name||'')+' '+(a.last_name||'')).trim();
    if(nm)out.push(nm);
    if(a.company)out.push(a.company);
    if(a.address_1)out.push(a.address_1);
    if(a.address_2)out.push(a.address_2);
    if(a.city)out.push(a.city);
    if(a.state)out.push(a.state);
    if(a.postcode)out.push(a.postcode);
    if(a.phone)out.push(a.phone);
    if(a.email&&!isFakeEmail(a.email))out.push(a.email);
    return out.map(function(l){return esc(l);}).join('<br>');
  }

  var itemSubtotal=0;
  var totalQty=0;
  (o.items||[]).forEach(function(i){itemSubtotal+=parseFloat(i.total)||0;totalQty+=parseInt(i.qty)||0;});

  var css=[
    '*{box-sizing:border-box;margin:0;padding:0;}',
    'body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#111;background:#fff;padding:50px 60px;line-height:1.5;}',
    '.page{max-width:680px;margin:0 auto;}',
    '.hdr{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:32px;}',
    '.logo{max-height:80px;max-width:200px;display:block;margin-bottom:4px;}',
    '.logo-txt{font-size:16px;font-weight:700;letter-spacing:1px;text-transform:uppercase;}',
    '.logo-dec{font-size:9px;color:#888;letter-spacing:3px;}',
    '.inv-ttl{font-size:20px;font-weight:700;letter-spacing:3px;text-transform:uppercase;}',
    '.rule{border:none;border-top:1.5px solid #111;margin:14px 0;}',
    '.rule-light{border:none;border-top:1px solid #ccc;margin:10px 0;}',
    '.addrs{display:flex;gap:0;margin:18px 0 20px;}',
    '.addr{flex:1;padding-right:20px;}',
    '.addr-lbl{font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;margin-bottom:8px;}',
    '.addr-val{font-size:11px;font-style:italic;line-height:1.75;color:#333;}',
    '.meta{width:100%;border-collapse:collapse;margin:14px 0;}',
    '.meta td{padding:7px 4px;border-bottom:1px solid #ddd;font-size:11.5px;}',
    '.meta td:first-child{font-weight:700;width:160px;}',
    'table.items{width:100%;border-collapse:collapse;margin-top:4px;}',
    'table.items th{font-size:11px;font-weight:700;text-align:left;padding:8px 8px 8px 0;border-bottom:1.5px solid #111;}',
    'table.items th.r,table.items td.r{text-align:right;}',
    'table.items td{font-size:11px;padding:9px 8px 9px 0;border-bottom:1px solid #e0e0e0;vertical-align:top;}',
    'table.items .var{font-size:10px;color:#555;font-style:italic;}',
    'table.items .sku{font-size:10px;color:#888;}',
    'table.items tfoot td{padding-top:10px;font-weight:700;border-top:1.5px solid #111;border-bottom:none;}',
    'table.items tfoot tr.ship td{font-weight:400;border-top:none;}',
    'table.items tfoot tr.grand td{font-size:13px;border-top:1.5px solid #111;padding-top:8px;}',
    'table.items tfoot tr.grand .vat{font-size:10px;font-weight:400;color:#666;}',
    '.footer{margin-top:36px;text-align:center;font-size:10.5px;color:#555;border-top:1px solid #ccc;padding-top:16px;line-height:1.8;}',
    '@media print{body{padding:20px 30px;}}'
  ].join('\n');

  var html='<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Tax Invoice '+esc(String(o.number))+'</title><style>'+css+'</style></head><body><div class="page">';

  // Header
  html+='<div class="hdr">';
  if(logoUrl){
    html+='<div><img class="logo" src="'+esc(logoUrl)+'" alt="logo"></div>';
  } else {
    html+='<div><div class="logo-txt">'+esc(CFG.store_name||'HAMBELELA ORGANIC')+'</div>';
    html+='<div class="logo-dec">✦ NATURAL &amp; ORGANIC ✦</div></div>';
  }
  html+='<div class="inv-ttl">Tax Invoice</div></div>';

  html+='<hr class="rule">';

  // Address columns
  html+='<div class="addrs">';
  html+='<div class="addr"><div class="addr-lbl">Billing Address</div><div class="addr-val">'+addrLines(b)+'</div></div>';
  html+='<div class="addr"><div class="addr-lbl">Shipping Address</div><div class="addr-val">'+addrLines(sh)+'</div></div>';
  html+='</div>';

  html+='<hr class="rule">';

  // Meta info
  html+='<table class="meta">';
  html+='<tr><td>Order Number</td><td>'+esc(String(o.number))+'</td></tr>';
  html+='<tr><td>Order Date</td><td>'+esc(dateStr)+'</td></tr>';
  html+='<tr><td>Payment Method</td><td>'+esc(pmLabel)+'</td></tr>';
  if(CFG.vat_number)html+='<tr><td>VAT Number</td><td>'+esc(CFG.vat_number)+'</td></tr>';
  html+='</table>';

  html+='<hr class="rule-light">';

  // Line items
  html+='<table class="items"><thead><tr>';
  html+='<th style="width:42%">Product</th><th>Price</th><th>Quantity</th><th class="r">Total</th>';
  html+='</tr></thead><tbody>';
  (o.items||[]).forEach(function(i){
    html+='<tr><td>'+esc(i.name);
    if(i.name.indexOf('grams')>-1||i.name.indexOf('ml')>-1){/* already in name */}
    html+='<br><span class="sku">SKU: '+esc(i.sku||'—')+'</span></td>';
    var savedLine=o.staff_print_pricing && o.staff_print_pricing.lines[i.id||i.line_item_id];
    if(savedLine){
      var pair=function(div){var old=fmt(savedLine.was/div),now=fmt(savedLine.charged/div);return old===now?now:'<del>'+old+'</del><br><strong>'+now+'</strong>';};
      html+='<td>'+pair(100*savedLine.qty)+'</td><td>'+savedLine.qty+'</td><td class="r">'+pair(100)+'</td></tr>';return;
    }
    var invReg=i.regular_price||i.price;
    html+='<td>'+(invReg>i.price+0.01?'<span style="text-decoration:line-through;color:#888;font-size:10px;">'+fmt(invReg)+'</span><br><strong>'+fmt(i.price)+'</strong>':fmt(i.price))+'</td>';
    html+='<td>'+i.qty+'</td>';
    html+='<td class="r">'+fmt(i.total)+'</td>';
    html+='</tr>';
  });
  html+='</tbody>';
  html+='<tfoot>';
  if(o.staff_print_pricing){
    var p=o.staff_print_pricing;
    var row=function(label,num){return '<tr class="ship"><td colspan="3">'+esc(label)+'</td><td class="r">'+fmt(num/100)+'</td></tr>';};
    html+=row(p.rows.length?'Items before discounts':'Subtotal',p.original);
    p.rows.forEach(function(r){html+=row(r[0],-r[1]);});
    p.fees.forEach(function(r){html+=row(r[0],r[1]);});
    if(p.shipping)html+=row('Shipping',p.shipping);
  }else{
  // Subtotal
  html+='<tr><td colspan="3">Subtotal</td><td class="r">'+fmt(itemSubtotal)+'</td></tr>';
  // Shipping
  if(o.shipping_total>0){
    var shipTitle=(o.shipping&&o.shipping[0]&&o.shipping[0].title)||'Shipping';
    html+='<tr class="ship"><td colspan="3">Shipping</td><td class="r">'+fmt(o.shipping_total)+' via '+esc(shipTitle)+'</td></tr>';
  }
  // Discount
  if(o.discount_total>0){
    html+='<tr class="ship"><td colspan="3">Discount</td><td class="r">−'+fmt(o.discount_total)+'</td></tr>';
  }
  }
  // Grand total
  html+='<tr class="grand"><td colspan="2">Total</td><td>'+totalQty+'</td>';
  html+='<td class="r">'+fmt(o.total)+'<br><span class="vat">(includes '+fmt(o.total_tax)+' VAT)</span></td></tr>';
  html+='</tfoot></table>';

  // Footer
  var footerText=CFG.receipt_footer||'Thank you for your business!';
  html+='<div class="footer">';
  html+=esc(footerText.toUpperCase())+'<br>';
  if(CFG.store_phone)html+='Tel: '+esc(CFG.store_phone)+'<br>';
  if(CFG.store_email&&CFG.store_email.indexOf('pos.local')===-1)html+='email: '+esc(CFG.store_email)+'<br>';
  if(CFG.store_address)html+=esc(CFG.store_address);
  html+='</div>';

  html+='</div></body></html>';

  var w=window.open('','_blank','width=820,height=960');
  if(!w){toast('Popup blocked — please allow popups for this site','err');return;}
  w.document.open();w.document.write(html);w.document.close();
  setTimeout(function(){w.print();},500);
}

// ── REPRINT RECEIPT FROM WC ORDER ───────────────────────────────
// Converts a WooCommerce order object (from orders page) into the
// same receipt format used by the POS, then calls printReceipt.
function reprintReceipt(o){
  var b=o.billing||{};
  var sa=o.shipping_address||{};
  var pm=PAYS.find(function(m){return m.id===o.payment_method;})||{label:o.payment_title||o.payment_method||'—'};
  var sc=o.shipping_total||0;

  // Reconstruct cart from WC line items
  // Prices from fmt_order are now VAT-INCLUSIVE per unit — use directly
  var cart=(o.items||[]).map(function(i){
    return {
      name:i.name,
      varLabel:'',
      lineId:i.id||i.line_item_id,
      price:i.price,   // already VAT-inclusive
      regularPrice:i.regular_price||i.price,
      qty:i.qty,
      img:'',
      productId:i.product_id,
    };
  });

  // Reconstruct totals from WC order data
  var sub=cart.reduce(function(s,i){return s+i.price*i.qty;},0);
  var tax=o.total_tax||0;
  var da=o.discount_total||0;
  var total=o.total;

  // Ship method object for receipt display
  var shipMethod=null;
  if(sc>0&&o.shipping&&o.shipping.length){
    shipMethod={title:o.shipping[0].title,cost:sc};
  } else if(sc>0){
    shipMethod={title:'Delivery',cost:sc};
  }

  // Build customer object with full details
  var custObj=null;
  if(b.first_name){
    custObj={
      name:(b.first_name+' '+(b.last_name||'')).trim(),
      email:b.email||'',
      phone:b.phone||'',
    };
  }

  var receiptObj={
    sourceOrderId:o.id,
    savedPricing:o.staff_print_pricing,
    cart:cart,
    sub:sub,
    tax:tax,
    da:da,
    sc:o.staff_print_pricing?o.staff_print_pricing.shipping/100:sc,
    total:total,
    payMethod:o.payment_method||'cash',
    customer:custObj,
    billing:b,
    shipMethod:shipMethod,
    orderNum:'#'+o.number,
    invoiceNum:o.number,
    time:o.date?new Date(o.date):new Date(),
    note:o.note||'',
    cashier:o.cashier||(o.is_pos?'Not recorded':'Customer'),
  };

  printReceipt(receiptObj, {}, S.printWidth||'80mm');
}

// ── INVENTORY ────────────────────────────────────────────────────
function invPage(){
  if(S.loadI)return el('div',{cls:'hloading'},[icon('clock','16px'),' Loading...']);
  var items=S.inv.filter(function(i){var q=S.invQ.toLowerCase();return !q||i.name.toLowerCase().includes(q)||(i.sku||'').toLowerCase().includes(q);});
  var tq=0,low=0;
  items.forEach(function(i){tq+=i.stock_qty||0;if(i.stock_qty>0&&i.stock_qty<=5)low++;});

  var tabBar=el('div',{cls:'htabs',style:{padding:'0 20px',borderBottom:'1.5px solid var(--bd)'}},[
    el('button',{cls:'htab'+(S.invTab==='stock'?' active':''),onClick:function(){S.invTab='stock';redraw();}},['Stock']),
    el('button',{cls:'htab'+(S.invTab==='log'?' active':''),onClick:function(){openInventoryHistory();}},['Change Log']),
  ]);

  if(S.invTab==='log')return inventoryHistoryPage(tabBar);
  return inventoryDashboardPage(tabBar);

  return el('div',{cls:'hpage'},[
    el('div',{cls:'hpage-head'},[
      el('h2',{cls:'hpage-title'},['Inventory']),
      el('div',{cls:'hpage-acts'},[
        el('button',{cls:'hbtn',disabled:S.invSaving,onClick:syncInventory},['Sync WooCommerce']),
      ]),
    ]),
    tabBar,
    // Staff-visible summary — units and low stock only, no financial values
    el('div',{cls:'hsumcards'},[
      scard('Total SKUs',String(items.length),'products tracked'),
      scard('Total Units',tq.toLocaleString(),'in stock'),
      scard('Low Stock',String(low),'≤5 units',low>0?'warn':''),
    ]),
    low>0?el('div',{style:{margin:'8px 20px 0',padding:'10px 14px',background:'#fffbeb',border:'1.5px solid #f59e0b',borderRadius:'8px',fontSize:'12px',color:'#92400e',fontWeight:'600'}},['⚠ '+low+' product(s) are low on stock (5 or fewer units remaining). Check and restock soon.']):null,
    el('div',{cls:'hinv-srch'},[
      (function(){
        var inp=el('input',{cls:'hinp',type:'text',placeholder:'Search products...',value:S.invQ});
        inp.addEventListener('keydown',function(e){e.stopPropagation();});
        inp.addEventListener('input',function(){
          S.invQ=this.value;
          // Update the table body in-place — do NOT call redraw() which destroys this input
          var tbody=D.getElementById('hinv-tbody');
          if(tbody){
            var q=S.invQ.toLowerCase();
            var filtered=S.inv.filter(function(i){return !q||i.name.toLowerCase().includes(q)||(i.sku||'').toLowerCase().includes(q);});
            tbody.innerHTML='';
            filtered.forEach(function(i){tbody.appendChild(buildInvRow(i));});
          }
        });
        return inp;
      })(),
    ]),
    el('div',{cls:'htable-wrap'},[
      el('table',{cls:'htbl hinv-table'},[
        invTableColGroup(),
        el('thead',{},[el('tr',{},[th('Product'),th('Variant'),th('Price'),th('Category'),th('Quantity'),th('Adjustment'),th('Set Quantity')])]),
        el('tbody',{id:'hinv-tbody'},items.map(buildInvRow)),
      ]),
    ]),
  ]);
}

// Dates in the inventory log are server-issued WordPress site time. Do not
// convert them through a workstation timezone or invent a client timestamp.
function invAuditTime(value){return value?String(value).replace('T',' ').slice(0,19):'Not recorded';}
function openInventoryHistory(item){
  S.invTab='log';S.invLogProduct=item?(item.stock_owner_id||item.id):0;
  S.invLogTitle=item?item.name+(item.attributes?' — '+item.attributes:''):'';
  S.invLogQ='';S.invLogFrom='';S.invLogTo='';fetchInventoryHistory(false);
}
function fetchInventoryHistory(append){
  if(append&&S.loadInvLog)return;
  var request=++S.invLogRequest;
  S.loadInvLog=true;S.invLogError='';
  if(!append){S.invLogData=[];S.invLogBefore=0;S.invLogMore=false;}
  var url='/inventory-log?paged=1&limit=50';
  if(S.invLogProduct)url+='&product_id='+encodeURIComponent(S.invLogProduct);
  if(S.invLogQ)url+='&q='+encodeURIComponent(S.invLogQ);
  if(S.invLogFrom)url+='&from='+encodeURIComponent(S.invLogFrom);
  if(S.invLogTo)url+='&to='+encodeURIComponent(S.invLogTo);
  if(append&&S.invLogBefore)url+='&before='+S.invLogBefore;
  redraw();
  return api(url).then(function(result){
    if(request!==S.invLogRequest)return;
    if(!result||!Array.isArray(result.rows))throw new Error('Could not read inventory history. Refresh the POS and retry.');
    S.invLogData=append?S.invLogData.concat(result.rows):result.rows;
    S.invLogMore=!!result.has_more;S.invLogBefore=result.next_before||0;
    S.loadInvLog=false;if(S.page==='inventory')redraw();
  }).catch(function(error){
    if(request!==S.invLogRequest)return;
    S.loadInvLog=false;S.invLogError=error.message||'Could not load history. Please retry.';
    if(S.page==='inventory')redraw();
  });
}
function inventoryHistoryPage(tabBar){
  var query=el('input',{cls:'hinp',type:'search',placeholder:'Search product, person, user ID or reason...',value:S.invLogQ||''});
  var from=el('input',{cls:'hinp',type:'date',value:S.invLogFrom||'','aria-label':'History from date'});
  var to=el('input',{cls:'hinp',type:'date',value:S.invLogTo||'','aria-label':'History to date'});
  function search(){S.invLogQ=query.value.trim();S.invLogFrom=from.value;S.invLogTo=to.value;fetchInventoryHistory(false);}
  [query,from,to].forEach(function(input){input.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Enter'){e.preventDefault();search();}});});
  var rows=S.invLogData||[];
  var content=rows.length?el('div',{cls:'htable-wrap'},[el('table',{cls:'htbl'},[
    el('thead',{},[el('tr',{},['Date & time','Product','Previous','New','Change','Changed by','Reason'].map(th))]),
    el('tbody',{},rows.map(function(r){var change=Number(r.new_qty)-Number(r.old_qty);return el('tr',{},[
      td(invAuditTime(r.created_at)),td(r.product_name||'Not recorded'),td(String(r.old_qty)),td(String(r.new_qty)),
      td((change>0?'+':'')+change),td((r.cashier_name||'Not recorded')+(Number(r.cashier_id)?' (WP #'+r.cashier_id+')':'')),
      td(el('span',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},[r.notes||'Not recorded'])),
    ]);})),
  ])]):(!S.loadInvLog&&!S.invLogError?el('div',{cls:'hempty2'},['No recorded adjustments match these filters.']):null);
  return el('div',{cls:'hpage',style:{overflow:'hidden',display:'flex',flexDirection:'column'}},[
    el('div',{cls:'hpage-head'},[el('h2',{cls:'hpage-title'},['Inventory history']),el('button',{cls:'hbtn',onClick:function(){S.invTab='stock';redraw();}},['Back to stock'])]),
    tabBar,
    el('div',{style:{padding:'12px 20px'}},[
      el('strong',{},[S.invLogTitle||'All products']),
      el('p',{cls:'hpage-meta'},['POS manual adjustments • Times use the store timezone. Older reasons may not have been recorded. Sales and product edits do not reset the last POS adjustment date.']),
      S.invLogProduct?el('button',{cls:'hbtn hbtn-sm',onClick:function(){openInventoryHistory();}},['Show all products']):null,
      el('div',{style:{display:'flex',gap:'8px',alignItems:'end',flexWrap:'wrap',marginTop:'12px'}},[
        el('label',{style:{flex:'1',minWidth:'210px'}},['Search',query]),el('label',{},['From',from]),el('label',{},['To',to]),
        el('button',{cls:'hbtn hbtn-primary',disabled:S.loadInvLog,onClick:search},['Search']),
        el('button',{cls:'hbtn',disabled:S.loadInvLog,onClick:function(){S.invLogQ='';S.invLogFrom='';S.invLogTo='';fetchInventoryHistory(false);}},['Clear / Refresh']),
      ]),
    ]),
    el('div',{style:{flex:'1',overflowY:'auto',padding:'0 20px 18px'}},[
      S.invLogError?el('div',{role:'alert',style:{padding:'12px',color:'#b91c1c'}},[S.invLogError,el('button',{cls:'hbtn',onClick:function(){fetchInventoryHistory(false);}},['Retry'])]):null,
      content,
      S.loadInvLog?el('div',{cls:'hloading'},['Loading history…']):null,
      S.invLogMore?el('button',{cls:'hbtn',disabled:S.loadInvLog,onClick:function(){fetchInventoryHistory(true);}},['Load older adjustments']):null,
    ]),
  ]);
}

function invCategories(){
  var set={};S.inv.forEach(function(i){(i.categories||'').split(',').forEach(function(c){c=c.trim();if(c)set[c]=true;});});
  return Object.keys(set).sort();
}
function invSuppliers(){
  var set={};S.inv.forEach(function(i){var s=(i.supplier||'').trim();if(s)set[s]=true;});
  return Object.keys(set).sort();
}
function invHasImage(i){return !!(i.image&&String(i.image).indexOf('placeholder')===-1);}
function invThreshold(i){return parseInt(i.low_threshold,10)||5;}
function getFilteredInv(){
  var q=(S.invQ||'').toLowerCase().trim();
  var recentCut=new Date();recentCut.setDate(recentCut.getDate()-14);
  return S.inv.filter(function(i){
    var hay=((i.name||'')+' '+(i.sku||'')+' '+(i.attributes||'')+' '+(i.categories||'')).toLowerCase();
    var status=i.stock_qty<=0?'oos':i.stock_qty<=invThreshold(i)?'low':'ok';
    var updated=i.last_updated?new Date(i.last_updated):null;
    return (!q||hay.indexOf(q)>-1)&&(!S.invCatF||(i.categories||'').toLowerCase().indexOf(S.invCatF.toLowerCase())>-1)&&(!S.invStockF||status===S.invStockF)&&(!S.invTypeF||i.type===S.invTypeF)&&(!S.invRecentF||(updated&&updated>=recentCut))&&(!S.invMissingSku||!i.sku)&&(!S.invNoImage||!invHasImage(i));
  });
}
function applyInvQuick(k){S.invQuickF=k;S.invStockF='';S.invMissingSku=false;S.invNoImage=false;S.invRecentF='';if(k==='low')S.invStockF='low';if(k==='oos')S.invStockF='oos';if(k==='missing-sku')S.invMissingSku=true;if(k==='missing-image')S.invNoImage=true;if(k==='recent')S.invRecentF='recent';}
function inventoryDashboardPage(tabBar){
  var items=getFilteredInv(), tq=0, low=0, oos=0;
  items.forEach(function(i){tq+=i.stock_qty||0;if(i.stock_qty<=0)oos++;else if(i.stock_qty<=invThreshold(i))low++;});
  function sel(label,key,opts){
    var s=D.createElement('select');s.className='hops-select';
    opts.forEach(function(o){var op=D.createElement('option');op.value=o[0];op.textContent=o[1];if(S[key]===o[0])op.selected=true;s.appendChild(op);});
    s.addEventListener('change',function(){S[key]=this.value;S.invQuickF='';redraw();});
    return el('label',{cls:'hops-field'},[el('span',{},[label]),s]);
  }
  var search=el('input',{type:'text',placeholder:'Search product, SKU, variant or category...',value:S.invQ||''});
  search.addEventListener('keydown',function(e){e.stopPropagation();});
  search.addEventListener('input',function(){S.invQ=this.value;var tb=D.getElementById('hinv-tbody');if(tb){tb.innerHTML='';getFilteredInv().forEach(function(i){tb.appendChild(buildInvRow(i));});}});
  var quicks=[['all','All Stock'],['low','Low Stock'],['oos','Out of Stock'],['missing-sku','Missing SKU'],['missing-image','Missing Image'],['recent','Recently Adjusted']];
  var showInvAdvanced=S.invFiltersOpen||!!(S.invCatF||S.invTypeF);
  var invBasicFilters=[
    el('div',{cls:'hops-search'},[icon('search','16px'),search]),
    sel('Stock','invStockF',[['','All Status'],['ok','OK'],['low','Low Stock'],['oos','Out of Stock']]),
    el('button',{cls:'hbtn hbtn-sm hfilters-toggle',onClick:function(){S.invFiltersOpen=!showInvAdvanced;redraw();}},[showInvAdvanced?'Less filters':'More filters']),
  ];
  var invAdvancedFilters=[
    sel('Category','invCatF',[['','All Categories']].concat(invCategories().map(function(c){return[c,c];}))),
    sel('Type','invTypeF',[['','All Types'],['simple','Simple'],['variable','Variable'],['variation','Variation']]),
  ];
  var invFilters=invBasicFilters.concat(showInvAdvanced?invAdvancedFilters:[]);
  invFilters.push(el('button',{cls:'hbtn hbtn-sm',onClick:function(){S.invQ='';S.invCatF='';S.invStockF='';S.invTypeF='';S.invSupplierF='';S.invRecentF='';S.invMissingSku=false;S.invNoImage=false;S.invQuickF='';redraw();}},['Clear']));
  return el('div',{cls:'hpage hinv-page'},[
    el('div',{cls:'hpage-head'},[el('h2',{cls:'hpage-title'},['Inventory']),el('div',{cls:'hpage-acts'},[
      el('button',{cls:'hbtn',disabled:S.invSaving,onClick:syncInventory},[icon('refresh','14px'),' Sync WooCommerce']),
      el('button',{cls:'hbtn',onClick:function(){exportInventoryRows(getFilteredInv(),'inventory-filtered');}},[icon('download','14px'),' Export View']),
      el('button',{cls:'hbtn',onClick:function(){exportInventoryRows(S.inv,'inventory-full');}},['Export Full']),
      el('button',{cls:'hbtn',onClick:function(){exportInventoryRows(S.inv.filter(function(i){return i.stock_qty>0&&i.stock_qty<=invThreshold(i); }),'inventory-low-stock');}},['Low Stock Report']),
    ])]),
    tabBar,
    el('div',{cls:'hsumcards'},[scard('Total SKUs',String(items.length),'filtered'),scard('Total Units',tq.toLocaleString(),'on hand'),scard('Low Stock',String(low),'needs review',low?'warn':''),scard('Out of Stock',String(oos),'unavailable',oos?'warn':'')]),
    invBulkActionBar(),
    el('div',{cls:'hops-quick'},quicks.map(function(q){return el('button',{cls:'hops-pill'+(S.invQuickF===q[0]?' active':''),onClick:function(){if(q[0]==='all'){S.invQuickF='';S.invStockF='';S.invMissingSku=false;S.invNoImage=false;S.invRecentF='';}else applyInvQuick(q[0]);redraw();}},[q[1]]);})),
    el('div',{cls:'horders-filters hops-panel hfilters-panel'+(showInvAdvanced?' open':'')},invFilters),
    el('div',{cls:'htable-wrap hinv-table-wrap'},[el('table',{cls:'htbl hinv-table'},[
      invTableColGroup(),
      el('thead',{},[el('tr',{},[th('Product'),th('Variant'),th('Price'),th('Category'),th('Quantity'),th('Adjustment'),th('Set Quantity')])]),
      el('tbody',{id:'hinv-tbody'},items.map(buildInvRow)),
    ])]),
  ]);
}
function invTableColGroup(){
  return el('colgroup',{},[
    el('col',{cls:'hinv-col-product'}),
    el('col',{cls:'hinv-col-variant'}),
    el('col',{cls:'hinv-col-price'}),
    el('col',{cls:'hinv-col-category'}),
    el('col',{cls:'hinv-col-quantity'}),
    el('col',{cls:'hinv-col-updated'}),
    el('col',{cls:'hinv-col-setqty'}),
  ]);
}
function exportInventoryRows(items,name){
  dlCSV(name+'-'+new Date().toISOString().slice(0,10)+'.csv',['Product','Variant','Price','SKU','Category','Quantity','Adjustment','Changed by','WordPress user ID','Reason'],items.map(function(i){return[i.name,i.attributes||'',Number(i.price||0).toFixed(2),i.sku||'',i.categories||'',i.stock_qty||0,i.last_updated||'',i.last_updated_by||'',i.last_updated_user_id||'',i.last_update_reason||''];}));
}

function invDirtyIds(){return Object.keys(S.invDirty||{});}
function invDirtyCount(){return invDirtyIds().length;}
function updateInvBulkBar(){
  var count=invDirtyCount();
  var counter=D.getElementById('hinv-unsaved-count');
  var save=D.getElementById('hinv-save-all');
  var discard=D.getElementById('hinv-discard-all');
  var status=D.getElementById('hinv-save-status');
  if(counter)counter.textContent=count+' unsaved change'+(count===1?'':'s');
  if(save){save.disabled=!count||S.invSaving||!S.canAdjustStock;save.classList.toggle('is-loading',!!S.invSaving);}
  if(discard)discard.disabled=!count||S.invSaving||!S.canAdjustStock;
  if(status)status.textContent=S.invSaving?'Saving changes...':'';
}
function setInvRowState(id){
  var row=D.querySelector('[data-inv-row="'+id+'"]');
  if(!row)return;
  var dirty=S.invDirty&&S.invDirty[id];
  row.classList.toggle('hinv-dirty-row',!!dirty);
  row.classList.toggle('hinv-error-row',!!(dirty&&dirty.error));
  var err=row.querySelector('[data-inv-error]');
  if(err)err.textContent=dirty&&dirty.error?dirty.error:'';
  var state=row.querySelector('[data-inv-state]');
  if(state)state.textContent=dirty&&dirty.error?'Failed':dirty?'Unsaved':'';
}
function markInvDirty(item,qtyInput,noteInput){
  if(!S.canAdjustStock)return;
  var value=String(qtyInput.value).trim(), raw=Number(value),id=String(item.id);
  var prior=S.invDirty[id];
  var notes=noteInput?noteInput.value||'':(prior?prior.notes||'':'');
  if(value===''||!Number.isSafeInteger(raw)||raw<0){
    S.invDirty[id]={id:item.id,qty:value,notes:notes,name:item.name,original:prior?prior.original:(item.stock_qty||0),error:'Enter a whole-number quantity of zero or more'};
  }else if(raw===(item.stock_qty||0)){
    delete S.invDirty[id];
  }else{
    S.invDirty[id]={id:item.id,qty:raw,notes:notes,name:item.name,original:prior?prior.original:(item.stock_qty||0),error:''};
  }
  setInvRowState(id);updateInvBulkBar();
}
function discardInventoryChanges(){
  S.invDirty={};
  toast('Inventory changes discarded','info');
  redraw();
}
function saveInventoryChanges(){
  var ids=invDirtyIds();
  if(!ids.length||S.invSaving||!S.canAdjustStock)return;
  if(ids.length>250){toast('Save 250 stock adjustments or fewer at once.','err');return;}
  var invalid=ids.some(function(id){var d=S.invDirty[id];return !Number.isSafeInteger(d.qty)||d.qty<0;});
  if(invalid){toast('Correct the highlighted quantities before saving.','err');return;}
  var previousReason=S.invDirty[ids[0]].notes||'';
  if(ids.some(function(id){return (S.invDirty[id].notes||'')!==previousReason;}))previousReason='';
  var common=el('input',{cls:'hinp',id:'hinv-batch-reason',type:'text',value:previousReason,required:true,'aria-label':'Reason for these stock changes',placeholder:'e.g. Stock count correction or stock received',maxLength:500});
  var body=el('div',{},[
    el('p',{cls:'hpage-meta'},['Enter one reason for this batch. It will be saved with each product’s change, your name and the date.']),
    el('label',{'for':'hinv-batch-reason'},['Reason for these stock changes (required)']),
    el('div',{style:{margin:'8px 0 16px'}},[common]),
    el('div',{cls:'htable-wrap',style:{maxHeight:'50vh',overflowY:'auto'}},[el('table',{cls:'htbl'},[
      el('thead',{},[el('tr',{},['Product / variant','Previous','New'].map(th))]),
      el('tbody',{},ids.map(function(id){var d=S.invDirty[id],item=S.inv.find(function(i){return String(i.id)===id;});
        return el('tr',{},[td(d.name+(item&&item.attributes?' — '+item.attributes:'')),td(String(d.original)),td(String(d.qty))]);
      })),
    ])]),
    el('div',{style:{display:'flex',justifyContent:'flex-end',gap:'8px',marginTop:'16px'}},[
      el('button',{cls:'hbtn',onClick:closeModal},['Cancel']),
      el('button',{cls:'hbtn hbtn-primary',onClick:function(){
        var reason=common.value.trim();
        if(!reason){toast('Enter a reason for these stock changes.','err');common.focus();return;}
        ids.forEach(function(id){S.invDirty[id].notes=reason;});closeModal();commitInventoryChanges();
      }},['Save adjustments']),
    ]),
  ]);
  common.addEventListener('keydown',function(e){e.stopPropagation();});
  openModal('Review stock adjustments',body,'lg',{closeOnBackdrop:false});
}
function commitInventoryChanges(){
  var ids=invDirtyIds();
  if(!ids.length||S.invSaving||!S.canAdjustStock)return;
  var items=ids.map(function(id){var d=S.invDirty[id];return{id:d.id,qty:d.qty,notes:d.notes||'',expected_qty:d.original};});
  S.invSaving=true;redraw();
  return api('/inventory/bulk',{method:'POST',body:JSON.stringify({items:items})}).then(function(r){
    if(!r||!Array.isArray(r.saved)||!Array.isArray(r.failed))throw new Error('Could not confirm the save. Sync WooCommerce before retrying.');
    var failed={};(r.failed||[]).forEach(function(f){failed[String(f.id)]=f.error||'Save failed';});
    r.saved.forEach(function(saved){
      var id=String(saved.id);if(failed[id])return;
      S.inv.forEach(function(item){
        if(String(item.id)!==id&&(!saved.stock_owner_id||Number(item.stock_owner_id)!==Number(saved.stock_owner_id)))return;
        item.stock_qty=Number(saved.stock_qty);item.stock_value=(item.cost||0)*item.stock_qty;item.retail_value=(item.price||0)*item.stock_qty;
        if(!saved.unchanged){item.last_updated=saved.last_updated||'';item.last_updated_by=saved.last_updated_by||'';item.last_updated_user_id=saved.last_updated_user_id||0;item.last_update_reason=saved.last_update_reason||'';}
      });
      delete S.invDirty[id];
    });
    ids.forEach(function(id){if(S.invDirty[id])S.invDirty[id].error=failed[id]||'Save was not confirmed. Sync WooCommerce and review.';});
    S.invLogData=[];S.invSaving=false;
    toast(invDirtyCount()?'Some adjustments were not saved. Review the highlighted rows.':'Stock adjustments and history saved',invDirtyCount()?'err':'ok');redraw();
  }).catch(function(e){
    S.invSaving=false;toast(e.message||'Stock save failed','err');
    ids.forEach(function(id){if(S.invDirty[id])S.invDirty[id].error=e.message||'Stock save failed';});redraw();
  });
}
function invBulkActionBar(){
  var count=invDirtyCount();
  var bar=el('div',{cls:'hinv-bulkbar'},[
    el('div',{cls:'hinv-bulk-left'},[
      el('strong',{id:'hinv-unsaved-count'},[count+' unsaved change'+(count===1?'':'s')]),
      el('span',{id:'hinv-save-status',cls:'hpage-meta'},[S.invSaving?'Saving changes...':'']),
    ]),
    el('div',{cls:'hinv-bulk-actions'},[
      el('button',{id:'hinv-save-all',cls:'hbtn hbtn-primary'+(S.invSaving?' is-loading':''),disabled:!count||S.invSaving||!S.canAdjustStock,onClick:saveInventoryChanges},[S.invSaving?el('span',{cls:'hspinner'},[]):icon('check','14px'),' Save All Changes']),
      el('button',{id:'hinv-discard-all',cls:'hbtn',disabled:!count||S.invSaving||!S.canAdjustStock,onClick:discardInventoryChanges},[icon('x','14px'),' Discard Changes']),
    ]),
  ]);
  if(!S.canAdjustStock)bar.appendChild(el('div',{cls:'hinv-permission-note'},['Stock quantities are read-only for this user.']));
  return bar;
}

function buildInvRow(i){
  return buildInvRowRich(i);
  var qi=el('input',{type:'number',cls:'hqinp',value:String(i.stock_qty||0)});
  var ni=el('input',{type:'text',cls:'hqinp',style:{width:'80px',marginLeft:'4px'},placeholder:'Note...'});
  qi.addEventListener('keydown',function(e){e.stopPropagation();});
  ni.addEventListener('keydown',function(e){e.stopPropagation();});
  qi.addEventListener('blur',function(e){
    var nq=parseInt(e.target.value,10);
    if(!isNaN(nq)&&nq!==i.stock_qty){
      api('/inventory/'+i.id,{method:'PUT',body:JSON.stringify({qty:nq,notes:ni.value||''})}).then(function(){
        i.stock_qty=nq;i.stock_value=(i.cost||0)*nq;i.retail_value=(i.price||0)*nq;
        S.invLogData=[];
        toast('Stock updated','ok');
      }).catch(function(e){toast(e.message,'err');});
    }
  });
  return el('tr',{},[
    td(i.name),
    td(i.attributes||'—'),
    td(el('code',{style:{fontSize:'11px'}},[i.sku||'—'])),
    td(fmt(i.price)),
    td(el('b',{},[i.stock_qty==null?'∞':String(i.stock_qty)])),
    td(i.stock_qty==null?badge('grey','—'):i.stock_qty<=0?badge('red','Out'):i.stock_qty<=5?badge('yellow','Low'):badge('green','OK')),
    el('td',{style:{display:'flex',gap:'4px',alignItems:'center'}},[qi,ni]),
  ]);
}

// ── REPORTS ──────────────────────────────────────────────────────
function buildInvRowRich(i){
  var dirty=S.invDirty[String(i.id)]||null;
  var qiSafe=el('input',{type:'number',cls:'hqinp hinv-qty-input',value:String(dirty?dirty.qty:(i.stock_qty||0)),disabled:!S.canAdjustStock||S.invSaving||!i.manage_stock,min:'0',step:'1','aria-label':'Set quantity for '+i.name+' '+(i.attributes||'')});
  qiSafe.addEventListener('keydown',function(e){e.stopPropagation();});
  qiSafe.addEventListener('input',function(){markInvDirty(i,qiSafe,null);});
  qiSafe.addEventListener('change',function(){markInvDirty(i,qiSafe,null);});
  var editSafe=i.parent_id||i.id;
  var editUrlSafe=(SITE_URL||'')+'/wp-admin/post.php?post='+editSafe+'&action=edit';
  var controlsSafe=[qiSafe];
  controlsSafe.push(el('span',{cls:'hinv-row-state','data-inv-state':'1'},[dirty&&dirty.error?'Failed':dirty?'Unsaved':'']));
  var row=el('tr',{'data-inv-row':String(i.id),cls:(dirty?'hinv-dirty-row ':'')+(dirty&&dirty.error?'hinv-error-row':'')},[
    td(el('div',{cls:'hinv-prod'},[
      invHasImage(i)?el('img',{src:i.image,alt:'',loading:'lazy'}):el('div',{cls:'hinv-thumb-empty'},[icon('inventory','16px')]),
      el('div',{},[el('a',{href:editUrlSafe,target:'_blank',rel:'noopener',cls:'hinv-name'},[i.name]),el('div',{cls:'hpage-meta'},[i.type||'product'])]),
    ])),
    td(i.attributes||'-'),
    td(el('span',{style:{fontWeight:'800',color:'var(--tx)'}},[fmt(i.price||0)])),
    td(i.categories||'-'),
    td(el('b',{},[i.stock_qty==null?'Unlimited':String(i.stock_qty)])),
    td(el('div',{},[
      el('div',{},[invAuditTime(i.last_updated)]),
      el('div',{cls:'hpage-meta'},['By: '+(String(i.last_updated_by||'').trim()||(i.last_updated?'Not recorded':'No recorded adjustment'))]),
      el('button',{cls:'hbtn hbtn-sm',title:'View adjustment history for '+i.name,onClick:function(){openInventoryHistory(i);}},['History']),
    ])),
    td(el('div',{cls:'hinv-setqty-control'},controlsSafe.concat([el('small',{'data-inv-error':'1',cls:'hinv-error-msg'},[dirty&&dirty.error?dirty.error:''])]))),
  ]);
  return row;
  var qi=el('input',{type:'number',cls:'hqinp',value:String(i.stock_qty||0)});
  var ni=el('input',{type:'text',cls:'hqinp',style:{width:'96px',marginLeft:'4px'},placeholder:'Note...'});
  qi.addEventListener('keydown',function(e){e.stopPropagation();});
  ni.addEventListener('keydown',function(e){e.stopPropagation();});
  qi.addEventListener('blur',function(e){
    var nq=parseInt(e.target.value,10);
    if(!isNaN(nq)&&nq!==i.stock_qty){
      api('/inventory/'+i.id,{method:'PUT',body:JSON.stringify({qty:nq,notes:ni.value||''})}).then(function(){
        i.stock_qty=nq;i.stock_value=(i.cost||0)*nq;i.retail_value=(i.price||0)*nq;S.invLogData=[];toast('Stock updated','ok');redraw();
      }).catch(function(e){toast(e.message,'err');});
    }
  });
  var editId=i.parent_id||i.id;
  var editUrl=(SITE_URL||'')+'/wp-admin/post.php?post='+editId+'&action=edit';
  var margin=(i.price||0)-(i.cost||0);
  var status=i.stock_qty==null?'none':i.stock_qty<=0?'oos':i.stock_qty<=invThreshold(i)?'low':'ok';
  var skuEl=i.sku?el('button',{cls:'hinv-copy',title:'Copy SKU',onClick:function(){if(navigator.clipboard)navigator.clipboard.writeText(i.sku);toast('SKU copied','ok');}},[i.sku]):el('span',{cls:'hpage-meta'},['Missing']);
  return el('tr',{},[
    td(el('div',{cls:'hinv-prod'},[
      invHasImage(i)?el('img',{src:i.image,alt:'',loading:'lazy'}):el('div',{cls:'hinv-thumb-empty'},[icon('inventory','16px')]),
      el('div',{},[el('a',{href:editUrl,target:'_blank',rel:'noopener',cls:'hinv-name'},[i.name]),el('div',{cls:'hpage-meta'},[i.type||'product'])]),
    ])),
    td(i.attributes||'-'),
    td(skuEl),
    td(i.categories||'-'),
    td(i.supplier||'-'),
    td(fmt(i.cost||0)),
    td(fmt(i.price)),
    td(el('b',{},[i.stock_qty==null?'∞':String(i.stock_qty)])),
    td(fmt(i.stock_value||0)),
    td(el('span',{style:{fontWeight:'800',color:margin>=0?'#247E5B':'#B84A4A'}},[fmt(margin)])),
    td(status==='none'?badge('grey','-'):status==='oos'?badge('red','Out'):status==='low'?badge('yellow','Low'):badge('green','OK')),
    td(i.last_updated?fdateOnly(i.last_updated):'-'),
    el('td',{style:{display:'flex',gap:'4px',alignItems:'center'}},[qi,ni]),
  ]);
}

function reportsPage(){
  if(!S.canViewFinancial)return el('p',{cls:'hpage-meta'},['Reports are available to the owner only.']);
  if(S.repTab==='delivery'&&!S.dr){startDelivery(S.rpP);return el('p',{},['Loading shipping records…']);}
  if(S.repTab!=='delivery'&&S.loadR)return el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Loading reports...']);
  if(S.repTab!=='delivery'&&!S.reports&&!S.loadR){fetchReports('today');return el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Loading...']);}

  // Period controls (hidden on non-period tabs)
  var periodTabs=['summary','products','refunds','delivery','vat','profit','monthly'];
  var showPeriod=periodTabs.indexOf(S.repTab)!==-1;

  return el('div',{cls:'hpage',style:{overflow:'hidden',display:'flex',flexDirection:'column'}},[
    el('div',{cls:'hpage-head'},[
      el('h2',{cls:'hpage-title'},['Reports & Analytics']),
      showPeriod?el('div',{cls:'hpage-acts'},
        (S.repTab==='delivery'?['today','week','month','year','since-march']:['today','week','month','year']).map(function(p){
          return el('button',{cls:'hbtn'+(S.rpP===p&&!S.rpFrom?' hbtn-primary':''),onClick:function(){S.rpFrom='';S.rpTo='';if(S.repTab==='delivery')startDelivery(p);else fetchReports(p);}},
            [p==='since-march'?'Since 1 March 2026':p.charAt(0).toUpperCase()+p.slice(1)]);
        }).concat([
          el('input',{type:'date',cls:'hinp',style:{width:'130px'},value:S.rpFrom,onChange:function(e){S.rpFrom=e.target.value;}}),
          el('input',{type:'date',cls:'hinp',style:{width:'130px'},value:S.rpTo,onChange:function(e){S.rpTo=e.target.value;}}),
          el('button',{cls:'hbtn hbtn-primary',onClick:function(){if(S.repTab==='delivery')startDelivery(S.rpP);else fetchReports(S.rpP);}},['Apply']),
        ])
      ):null,
    ]),
    // Report tabs
    el('div',{cls:'htabs',style:{padding:'0 20px',borderBottom:'1.5px solid var(--bd)'}},[
      el('button',{cls:'htab'+(S.repTab==='summary'?' active':''),onClick:function(){if(S.repTab==='delivery'){if(S.rpP==='since-march'){S.rpP='month';S.rpFrom='';S.rpTo='';}fetchReports(S.rpP);}S.repTab='summary';redraw();}},['Summary']),
      el('button',{cls:'htab'+(S.repTab==='products'?' active':''),onClick:function(){if(S.repTab==='delivery'){if(S.rpP==='since-march'){S.rpP='month';S.rpFrom='';S.rpTo='';}fetchReports(S.rpP);}S.repTab='products';redraw();}},['Products']),
      el('button',{cls:'htab'+(S.repTab==='refunds'?' active':''),onClick:function(){if(S.repTab==='delivery'){if(S.rpP==='since-march'){S.rpP='month';S.rpFrom='';S.rpTo='';}fetchReports(S.rpP);}S.repTab='refunds';redraw();}},['Refunds']),
      el('button',{cls:'htab'+(S.repTab==='delivery'?' active':''),onClick:function(){
        S.repTab='delivery';startDelivery(S.rpP);
      }},['Delivery']),
      el('button',{cls:'htab'+(S.repTab==='vat'?' active':''),onClick:function(){
        if(S.repTab==='delivery'){if(S.rpP==='since-march'){S.rpP='month';S.rpFrom='';S.rpTo='';}fetchReports(S.rpP);}S.repTab='vat';redraw();
      }},['VAT']),
      el('button',{cls:'htab'+(S.repTab==='profit'?' active':''),onClick:function(){
        if(S.repTab==='delivery'){if(S.rpP==='since-march'){S.rpP='month';S.rpFrom='';S.rpTo='';}fetchReports(S.rpP);}S.repTab='profit';redraw();
      }},['Profit']),
      el('button',{cls:'htab'+(S.repTab==='monthly'?' active':''),onClick:function(){
        if(S.repTab==='delivery'){if(S.rpP==='since-march'){S.rpP='month';S.rpFrom='';S.rpTo='';}fetchReports(S.rpP);}S.repTab='monthly';redraw();
      }},['Monthly']),
      el('button',{cls:'htab'+(S.repTab==='inventory'?' active':''),onClick:function(){
        if(S.repTab==='delivery'){if(S.rpP==='since-march'){S.rpP='month';S.rpFrom='';S.rpTo='';}fetchReports(S.rpP);}S.repTab='inventory';if(!S.inv.length)fetchInv();redraw();
      }},['Inventory']),
    ]),
    el('div',{style:{flex:'1',overflowY:'auto',padding:'16px 20px'}},[
      S.repTab==='delivery'?buildDeliveryReport():S.reports&&S.reports.error
        ?el('div',{cls:'hempty2'},['⚠ Could not load: '+S.reports.error])
        :(!S.reports?el('div',{cls:'hempty2'},['Loading...']):
          S.repTab==='products'?buildProductsReport():
          S.repTab==='refunds'?buildRefundsReport():
          S.repTab==='vat'?buildVATReport():
          S.repTab==='profit'?buildProfitReport():
          S.repTab==='monthly'?buildMonthlyReport():
          S.repTab==='inventory'?buildInventoryReport():
          buildReports()),
    ]),
  ]);
}
function buildReports(){
  var d=S.reports;
  if(!d)return el('div',{cls:'hempty2'},['No data yet.']);
  var t=d.totals||{count:0,sales:0,tax:0,discount:0};

  // Payment breakdown — total by method id using PAYS labels
  function methodTotal(ids){
    return (d.by_method||[]).filter(function(r){
      var m=(r.method||'').toLowerCase();
      return ids.some(function(id){return m===id||m.includes(id);});
    }).reduce(function(s,r){return s+(r.total||0);},0);
  }
  var cashTotal   = methodTotal(['cash']);
  var cardTotal   = methodTotal(['swipe','card','stripe','card/swipe']);
  var eftTotal    = methodTotal(['eft']);
  var netbankTotal= methodTotal(['netbank','netbank wallet']);
  var otherTotal  = (t.sales||0)-cashTotal-cardTotal-eftTotal-netbankTotal;

  // ── PAYMENT DRILL-DOWN ──
  function drillDown(methodLabel){
    S.payDrill=(S.payDrill===methodLabel)?null:methodLabel; // toggle
    var el2=D.getElementById('hpay-drill');
    if(el2)el2.parentNode.replaceChild(buildPayDrill(),el2);
  }

  function buildPayDrill(){
    var wrap=D.createElement('div');
    wrap.id='hpay-drill';
    if(!S.payDrill){wrap.style.display='none';return wrap;}
    // Use payMatches so Card/Swipe, NetBank Wallet etc. all resolve correctly
    var orders=(S.orders||[]).filter(function(o){
      return payMatches(o, S.payDrill);
    });
    // Also filter from reports period if possible
    wrap.style.cssText='margin-top:12px;';
    var total=orders.reduce(function(s,o){return s+(parseFloat(o.total)||0);},0);
    wrap.appendChild(el('div',{cls:'hrep-card'},[
      el('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px'}},[
        el('h3',{cls:'hrep-title'},[S.payDrill+' Orders']),
        el('div',{style:{display:'flex',gap:'8px',alignItems:'center'}},[
          el('span',{style:{fontSize:'12px',color:'#6b7280'}},[(orders.length)+' orders · Total: '+fmt(total)]),
          el('button',{cls:'hbtn hbtn-sm',onClick:function(){
            S.ordPayF=S.payDrill;S.payDrill=null;go('orders');
          }},['Filter in Orders']),
          el('button',{cls:'hbtn hbtn-sm',onClick:function(){S.payDrill=null;var e2=D.getElementById('hpay-drill');if(e2)e2.style.display='none';}},['✕ Close']),
        ]),
      ]),
      orders.length?el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},[th('Order'),th('Customer'),th('Amount'),th('Date'),th('')])]),
        el('tbody',{},orders.slice(0,50).map(function(o){
          var b=o.billing||{};
          var name=(b.first_name?(b.first_name+' '+b.last_name).trim():'Walk-in customer');
          return el('tr',{},[
            td(el('strong',{},['#'+o.number])),
            td(name),
            td(el('strong',{},[fmt(o.total)])),
            td(fdateOnly(o.date)),
            td(el('button',{cls:'hbtn hbtn-sm',onClick:function(){showOrderDetail(o);}},['View'])),
          ]);
        })),
        el('tfoot',{},[el('tr',{style:{fontWeight:'700',background:'#f0fdf4'}},[
          td('TOTAL ('+orders.length+' orders)'),td(''),td(el('strong',{style:{color:'#16a34a'}},[fmt(total)])),td(''),td(''),
        ])]),
      ]):el('div',{style:{padding:'20px',textAlign:'center',color:'#9ca3af',fontSize:'13px'}},['No orders found for "'+S.payDrill+'" in loaded orders. Use "Filter in Orders" to search across all orders.']),
    ]));
    return wrap;
  }

  // Clickable payment card builder
  function pcard(label,total,method){
    var active=S.payDrill===method;
    var wrap=D.createElement('div');
    wrap.style.cssText='background:'+(active?'#f0fdf4':'#fff')+';border:1.5px solid '+(active?'#16a34a':'#e2e8f0')+';border-radius:10px;padding:14px 16px;cursor:pointer;transition:all .15s;';
    wrap.innerHTML='<div style="font-size:11px;font-weight:600;color:#6b7280;margin-bottom:6px;">'+label+'</div><div style="font-size:20px;font-weight:700;color:#111;">'+fmt(total)+'</div><div style="font-size:10px;color:'+(active?'#16a34a':'#9ca3af')+';">'+(active?'▲ Click to hide orders':'▼ Click to see orders')+'</div>';
    wrap.addEventListener('click',function(){drillDown(method);});
    return wrap;
  }

  return el('div',{},[
    // Row 1 — totals
    el('div',{cls:'hsumcards'},[
      scard('Total Sales',   fmt(t.sales||0),  (t.count||0)+' orders'),
      scard('Tax Collected', fmt(t.tax||0),    '15% VAT included'),
      scard('Discounts',     fmt(t.discount||0),''),
      scard('Avg Order',     fmt(t.count>0?(t.sales/t.count):0),'per transaction'),
    ]),
    // Row 2 — clickable payment cards
    el('div',{style:{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:'8px',marginTop:'8px'}},[
      pcard('Cash',         cashTotal,    'cash'),
      pcard('Card/Swipe',   cardTotal,    'swipe'),
      pcard('EFT',          eftTotal,     'eft'),
      pcard('NetBank',      netbankTotal, 'netbank'),
      (function(){var w=D.createElement('div');w.style.cssText='background:#fff;border:1.5px solid #e2e8f0;border-radius:10px;padding:12px 14px;';w.innerHTML='<div style="font-size:10px;font-weight:600;color:#6b7280;margin-bottom:5px;">Refunds</div><div style="font-size:18px;font-weight:700;color:'+(t.refunds>0?'#dc2626':'#111')+';">'+fmt(t.refunds||0)+'</div>';return w;})(),
    ]),
    // Drill-down panel (shown when a payment card is clicked)
    buildPayDrill(),
    // Action bar + export
    el('div',{style:{padding:'10px 0 0',display:'flex',gap:'8px',alignItems:'center',flexWrap:'wrap'}},[
      el('button',{cls:'hbtn hbtn-primary',onClick:function(){showDailySummary();}},['Daily Sales Summary']),
      exportBar(
        function(){var rows=(d.daily||[]).map(function(day){return[day.date,day.count||0,fmt(day.total||0)];});dlCSV('sales-summary-'+S.rpP+'.csv',['Date','Orders','Total'],rows);},
        function(){var rows=(d.daily||[]).map(function(day){return[day.date,day.count||0,day.total||0];});dlExcel('sales-summary-'+S.rpP+'.xls',['Date','Orders','Total'],rows);},
        function(){var rows=(d.daily||[]).map(function(day){return[day.date,day.count||0,fmt(day.total||0)];});dlPDF('Sales Summary — '+S.rpP,['Date','Orders','Total'],rows);}
      ),
    ]),
    (t.count===0)
      ?el('div',{style:{padding:'24px',textAlign:'center',color:'#9ca3af',fontSize:'13px'}},['No orders found for this period. Try a different date range.'])
      :el('div',{cls:'hrep-grid',style:{marginTop:'10px'}},[
          rpCard('By Payment Method', d.by_method||[],  ['Method','Orders','Total'],  function(r){return[r.method, r.count, fmt(r.total)];}),
          rpCard('By Cashier',        d.by_cashier||[], ['Cashier','Orders','Total'], function(r){return[r.cashier,r.count, fmt(r.total)];}),
          rpCard('By Status',         d.by_status||[],  ['Status','Orders','Total'],  function(r){return[r.status, r.count, fmt(r.total)];}),
          el('div',{cls:'hrep-card'},[
            el('h3',{cls:'hrep-title'},['Daily Sales (last 14 days)']),
            el('div',{cls:'hbarchart'},barChart(d.daily||[])),
          ]),
        ]),
  ]);
}

function buildProductsReport(){
  var d=S.reports;
  var prods=d.top_products||[];
  if(!prods.length)return el('div',{style:{padding:'30px',textAlign:'center',color:'#9ca3af',fontSize:'13px'}},['No product sales data for this period.']);
  var prodHeaders=['#','Product','Units Sold','Revenue'];
  var prodRows=prods.map(function(p,i){return[i+1,p.name,p.qty||0,fmt(p.total)];});
  return el('div',{},[
    el('div',{cls:'hsumcards'},[
      scard('Products Sold', String(prods.length), 'unique SKUs'),
      scard('Top Product', prods[0]?prods[0].name.substring(0,20)+'…':'—', prods[0]?fmt(prods[0].total):''),
      scard('Total Units', String(prods.reduce(function(s,p){return s+(p.qty||0);},0)), ''),
      scard('Avg Revenue', fmt(prods.length>0?prods.reduce(function(s,p){return s+(p.total||0);},0)/prods.length:0), 'per product'),
    ]),
    exportBar(
      function(){dlCSV('products-'+S.rpP+'.csv',prodHeaders,prodRows);},
      function(){dlExcel('products-'+S.rpP+'.xls',prodHeaders,prods.map(function(p,i){return[i+1,p.name,p.qty||0,p.total||0];}));},
      function(){dlPDF('Product Sales — '+S.rpP,prodHeaders,prodRows);}
    ),
    el('div',{style:{padding:'14px 20px'}},[
      el('div',{cls:'hrep-card'},[
        el('h3',{cls:'hrep-title'},['Revenue per Product']),
        el('table',{cls:'htbl'},[
          el('thead',{},[el('tr',{},[th('#'),th('Product'),th('Units Sold'),th('Revenue'),th('% of Total')])]),
          el('tbody',{},(function(){
            var totalRev=prods.reduce(function(s,p){return s+(p.total||0);},0);
            return prods.map(function(p,idx){
              var pct=totalRev>0?((p.total/totalRev)*100).toFixed(1):'0';
              return el('tr',{},[
                td(String(idx+1)),
                td(p.name),
                td(String(p.qty||0)),
                td(el('strong',{},[fmt(p.total)])),
                td(el('div',{style:{display:'flex',alignItems:'center',gap:'7px'}},[
                  el('div',{style:{flex:'1',background:'#e5e7eb',borderRadius:'4px',height:'6px',overflow:'hidden'}},[
                    el('div',{style:{width:pct+'%',background:'#4ade80',height:'100%',borderRadius:'4px'}},[]),
                  ]),
                  el('span',{style:{fontSize:'11px',color:'#6b7280',minWidth:'35px'}},[pct+'%']),
                ])),
              ]);
            });
          })()),
        ]),
      ]),
    ]),
  ]);
}

function buildRefundsReport(){
  var d=S.reports;
  var t=d.totals||{};
  var refundTotal=t.refunds||0;
  var netSales=(t.sales||0)-refundTotal;
  return el('div',{},[
    el('div',{cls:'hsumcards'},[
      scard('Gross Sales',  fmt(t.sales||0),  (t.count||0)+' orders'),
      scard('Refunds',      fmt(refundTotal), 'issued this period', refundTotal>0?'warn':''),
      scard('Net Sales',    fmt(netSales),    'after refunds'),
      scard('Refund Rate',  t.sales>0?((refundTotal/t.sales)*100).toFixed(1)+'%':'0%', ''),
    ]),
    el('div',{style:{padding:'14px 20px'}},[
      el('div',{cls:'hrep-card'},[
        el('h3',{cls:'hrep-title'},['Refund Details']),
        el('p',{style:{fontSize:'12px',color:'#6b7280',marginBottom:'10px'}},['Detailed refund records are available in the Refunds section. Total refunds for this period: '+fmt(refundTotal)+'.']),
        el('button',{cls:'hbtn hbtn-primary',onClick:function(){go('refunds');}},['↩ Go to Refunds']),
      ]),
    ]),
  ]);
}

// ── EXPORT HELPERS ────────────────────────────────────────────────
function dlCSV(filename,headers,rows){
  var lines=[headers.join(',')].concat(rows.map(function(r){return r.map(function(c){return typeof c==='string'?'"'+c.replace(/"/g,'""')+'"':c;}).join(',');}));
  var a=D.createElement('a');a.href='data:text/csv;charset=utf-8,'+encodeURIComponent(lines.join('\n'));a.download=filename;a.click();toast('CSV downloaded','ok');
}

function dlExcel(filename,headers,rows){
  // Simple Excel-compatible TSV wrapped in XML for proper .xls open
  var xml='<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report"><Table>';
  function row2xml(cells){return '<Row>'+cells.map(function(c){return '<Cell><Data ss:Type="'+(typeof c==='number'?'Number':'String')+'">'+String(c).replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</Data></Cell>';}).join('')+'</Row>';}
  xml+=row2xml(headers)+rows.map(row2xml).join('')+'</Table></Worksheet></Workbook>';
  var a=D.createElement('a');a.href='data:application/vnd.ms-excel;charset=utf-8,'+encodeURIComponent(xml);a.download=filename;a.click();toast('Excel downloaded','ok');
}

function dlPDF(title,headers,rows){
  var w=window.open('','_blank','width=900,height=700');
  if(!w){toast('Allow popups to export PDF','err');return;}
  var trs=rows.map(function(r){return '<tr>'+r.map(function(c){return '<td>'+esc(String(c))+'</td>';}).join('')+'</tr>';}).join('');
  w.document.write('<!DOCTYPE html><html><head><title>'+esc(title)+'</title><style>body{font-family:Arial,sans-serif;padding:30px;font-size:12px}h2{margin-bottom:14px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:7px 10px;text-align:left}th{background:#f3f4f6;font-weight:700}tfoot td{font-weight:700;background:#f9fafb}@media print{button{display:none}}</style></head><body>');
  w.document.write('<h2>'+esc(title)+'</h2><p style="color:#666;font-size:11px">Generated: '+new Date().toLocaleString()+'</p>');
  w.document.write('<table><thead><tr>'+headers.map(function(h){return '<th>'+esc(h)+'</th>';}).join('')+'</tr></thead><tbody>'+trs+'</tbody></table>');
  w.document.write('<br><button onclick="window.print()" style="padding:8px 16px;background:#1a1a2e;color:#fff;border:none;border-radius:6px;cursor:pointer">🖨 Print / Save as PDF</button>');
  w.document.write('</body></html>');w.document.close();
}

function exportBar(onCSV,onExcel,onPDF){
  return el('div',{style:{display:'flex',gap:'6px',margin:'12px 0 4px'}},[
    el('button',{cls:'hbtn hbtn-sm',onClick:onCSV},['⬇ CSV']),
    el('button',{cls:'hbtn hbtn-sm',onClick:onExcel},['⬇ Excel']),
    el('button',{cls:'hbtn hbtn-sm',onClick:onPDF},['🖨 PDF']),
  ]);
}

// ── DELIVERY REPORT (PIN-protected) ──────────────────────────────
function startDelivery(p){
  if(!S.canViewFinancial)return;
  var seq=S.drSeq=(S.drSeq||0)+1,from=S.rpFrom||'',to=S.rpTo||'';
  if((!!from!==!!to)||(from&&from>to)){S.dr={err:'Choose both dates, with the start on or before the end.'};redraw();return;}
  S.rpP=p;S.dr={loading:true};S.drPage=0;S.drMethod='';S.drFind='';redraw();
  var base='/reports?view=delivery&period='+encodeURIComponent(p)+(from?'&from='+from+'&to='+to:'');
  var ledger={rows:[],source:[],notes:[],unconfirmed:0};
  function load(page){
    return apiForce(base+'&page='+page).then(function(d){
      if(seq!==S.drSeq)return;
      if(!d||!Array.isArray(d.source)||!Array.isArray(d.rows))throw Error('Delivery data was unavailable.');
      if(page===1){ledger.from=d.from;ledger.to=d.to;ledger.count=d.candidates;ledger.pages=d.pages;}
      if(d.from!==ledger.from||d.to!==ledger.to||d.candidates!==ledger.count||d.pages!==ledger.pages)throw Error('Orders changed while loading. Apply the dates again.');
      ledger.rows=ledger.rows.concat(d.rows);ledger.source=ledger.source.concat(d.source);ledger.notes=ledger.notes.concat(d.notes||[]);ledger.unconfirmed+=d.unconfirmed||0;
      if(page<d.pages){S.dr.progress=page+' / '+d.pages;if(S.repTab==='delivery'&&S.page==='reports')redraw();return load(page+1);}
      if(new Set(ledger.source.map(function(s){return s[0];})).size!==ledger.source.length)throw Error('Orders changed while loading. Apply the dates again.');
      S.dr=ledger;if(S.repTab==='delivery'&&S.page==='reports')redraw();
    });
  }
  load(1).catch(function(e){if(seq===S.drSeq){S.dr={err:e.message};if(S.repTab==='delivery'&&S.page==='reports')redraw();}});
}
function deliveryExport(name,headers,rows,excel){
  function cell(v){var s=String(v==null?'':v);if(typeof v==='string'&&/^[\s]*[=+@-]/.test(s)&&!/^[-]?\d+(\.\d+)?$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
  var text=[headers].concat(rows).map(function(r){return r.map(cell).join(excel?'\t':',');}).join('\r\n');
  var url=URL.createObjectURL(new Blob(['\ufeff',text,'\r\n'],{type:excel?'text/tab-separated-values;charset=utf-8':'text/csv;charset=utf-8'}));
  var a=D.createElement('a');a.href=url;a.download=name+(excel?'.tsv':'.csv');D.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},60000);
}
function buildDeliveryReport(){
  var d=S.dr;
  if(!d||d.loading)return el('p',{cls:'hpage-meta'},['Loading shipping records'+(d&&d.progress?' · '+d.progress:'')+'…']);
  if(d.err)return el('p',{cls:'hpage-meta'},['Delivery report unavailable: '+d.err]);
  var val=function(c){return fmt(c/100);}, num=function(c){return(c/100).toFixed(2);};
  var card=function(title,children){return el('section',{cls:'hrep-card',style:{marginTop:'14px',overflowX:'auto'}},[el('h3',{cls:'hrep-title'},[title])].concat(children));};
  var table=function(h,rows){return el('table',{cls:'htbl'},[el('thead',{},[el('tr',{},h.map(th))]),el('tbody',{},rows.map(function(r){return el('tr',{},r.map(function(v){return td(v);}));}))]);};
  var button=function(label,fn){return el('button',{cls:'hbtn hbtn-sm',onClick:fn},[label]);};
  var headers=['Order ID','Date','Status','Payment method','Shipping method','Group','Shipping charge excl. VAT','Shipping VAT','Shipping refund excl. VAT','Shipping VAT refunded','Net shipping excl. VAT','Net shipping VAT','Net shipping incl. VAT'];
  var totals=function(){return {ids:new Set(),c:0,v:0,r:0,t:0};};
  var add=function(a,id,c,v,r,t){a.ids.add(id);a.c+=c;a.v+=v;a.r+=r;a.t+=t;};
  var net=function(a){return a.c+a.v-a.r-a.t;};
  var total=totals(),group=new Map(),monthly=new Map(),days=new Map(),source=totals();
  var methods=Array.from(new Set(d.rows.map(function(r){return r.method;}))).sort();
  var rows=d.rows.filter(function(r){return (!S.drMethod||r.method===S.drMethod)&&(!S.drFind||String(r.id)===S.drFind);});
  rows.forEach(function(r){var key=r.group+' · '+r.method, m=r.date.slice(0,7), mk=m+' / '+key;
    [[group,key],[monthly,mk],[days,r.date]].forEach(function(pair){if(!pair[0].has(pair[1]))pair[0].set(pair[1],totals());add(pair[0].get(pair[1]),r.id,r.charge,r.vat,r.refund,r.refund_vat);});
    add(total,r.id,r.charge,r.vat,r.refund,r.refund_vat);
  });
  d.source.forEach(function(s){if(!S.drFind||String(s[0])===S.drFind)add(source,s[0],s[2],s[3],s[4],s[5]);});
  function summary(label,a){return [label,String(a.ids.size),val(a.c),val(a.v),val(a.r),val(a.t),val(net(a))];}
  var sh=['Group / saved method','Orders','Charge excl. VAT','Shipping VAT','Shipping refunds excl. VAT','VAT refunded','Net incl. VAT'];
  function entries(map){return Array.from(map.keys()).sort().map(function(k){return summary(k,map.get(k));});}
  var exp=rows.map(function(r){return [r.id,r.date,r.status,r.payment,r.method,r.group,num(r.charge),num(r.vat),num(r.refund),num(r.refund_vat),num(r.charge-r.refund),num(r.vat-r.refund_vat),num(r.charge+r.vat-r.refund-r.refund_vat)];});
  var fn='delivery-'+d.from+'-to-'+d.to;
  var bounds=el('div',{style:{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'8px'}},[]);
  var sel=el('select',{cls:'hsel','aria-label':'Shipping method'},[el('option',{value:''},['All shipping methods'])].concat(methods.map(function(m){return el('option',{value:m},[m]);})));sel.value=S.drMethod||'';sel.onchange=function(){S.drMethod=sel.value;S.drPage=0;redraw();};bounds.appendChild(sel);
  var inp=el('input',{cls:'hinp',placeholder:'Order ID',value:S.drFind||'','aria-label':'Find order ID'});bounds.appendChild(inp);var find=function(){S.drFind=inp.value.trim().replace(/^#/,'');S.drPage=0;redraw();};inp.onkeydown=function(e){if(e.key==='Enter')find();};bounds.appendChild(button('Find order',find));bounds.appendChild(button('Clear filters',function(){S.drFind='';S.drMethod='';S.drPage=0;redraw();}));
  var pg=S.drPage||0,end=Math.max(1,Math.ceil(rows.length/50));pg=Math.min(pg,end-1);
  var rec=entries(group);rec.push(summary('Sum of groups',total));
  if(!S.drMethod){rec.push(summary('WooCommerce order totals',source));rec.push(['Difference','',val(total.c-source.c),val(total.v-source.v),val(total.r-source.r),val(total.t-source.t),val(net(total)-net(source))]);}
  var monthRows=entries(monthly);
  for(var month=d.from.slice(0,7);month<=d.to.slice(0,7);){if(!Array.from(monthly.keys()).some(function(k){return k.slice(0,7)===month;}))monthRows.push(summary(month+' / No charges',totals()));var y=+month.slice(0,4),mm=+month.slice(5);month=mm===12?String(y+1)+'-01':month.slice(0,5)+String(mm+1).padStart(2,'0');}
  monthRows.sort(function(a,b){return a[0].localeCompare(b[0]);});
  return el('div',{id:'hdeliv-wrap'},[
    el('p',{cls:'hpage-meta'},[d.from+' to '+d.to+' · Order creation date, Windhoek time. Paid date required. Shipping refunds are attributed to the original order month.']),
    bounds,el('div',{cls:'hsumcards'},[scard('Net shipping incl. VAT',val(net(total)),'after shipping refunds'),scard('Orders with shipping',String(total.ids.size),'unique charged orders'),scard('Net shipping VAT',val(total.v-total.t),'saved on orders'),scard('Shipping refunded',val(total.r+total.t),'including refunded VAT')]),
    card('Shipping methods and reconciliation',[table(sh,rec),el('p',{cls:'hpage-meta'},[S.drMethod?'Clear the method filter to reconcile all methods to order totals.':'An order can appear under multiple methods; total order count is unique.'])]),
    card('Monthly breakdown',[table(['Month / group / saved method'].concat(sh.slice(1)),monthRows)]),
    card('Net shipping by day',[buildHBarChart(Array.from(days.keys()).sort().map(function(k){return {label:k,val:net(days.get(k))/100};}),days.size)]),
    card('Delivery orders',[el('p',{cls:'hpage-meta'},['One row per charged or refunded shipping line. Exports include all matching rows.']),
      button('Download CSV',function(){deliveryExport(fn,headers,exp,false);}),button('Excel (TSV)',function(){deliveryExport(fn,headers,exp,true);}),button('Print / PDF',function(){dlPDF('Delivery '+d.from+' to '+d.to,headers,exp);}),
      table(headers,exp.slice(pg*50,(pg+1)*50)),el('p',{},['Page '+(pg+1)+' of '+end+' · '+exp.length+' shipping lines']),
      pg?button('Previous',function(){S.drPage=pg-1;redraw();}):null,pg+1<end?button('Next',function(){S.drPage=pg+1;redraw();}):null]),
    d.notes.length?card('Refund and method exceptions',Array.from(new Set(d.notes)).map(function(n){return el('p',{},[n]);})):null
  ]);
}

// ── VAT REPORT (PIN-protected) ────────────────────────────────────
function buildVATReport(){
  var d=S.reports;
  var t=d.totals||{};

  // ── Core formula: VAT on product sales only (exclude shipping) ──
  var shipping      = t.shipping_total||d.shipping_total||0;
  var gross         = t.sales||0;
  var vatableSales  = Math.round((gross - shipping)*100)/100;
  var vatCollected  = Math.round(vatableSales*15/115*100)/100;
  var exVAT         = Math.round((vatableSales - vatCollected)*100)/100;
  var refundAmt     = t.refunds||0;
  var refundVAT     = Math.round(refundAmt*15/115*100)/100;
  var netVAT        = Math.round((vatCollected - refundVAT)*100)/100;
  var orders        = t.count||0;
  var daily         = d.daily||[];
  var byMethod      = d.by_method||[];
  var prods         = d.top_products||[];
  var refundRows    = d.refund_rows||[];

  // Period label
  var periodLabel = d.from&&d.to ? d.from.slice(0,10)+' – '+d.to.slice(0,10) : (S.rpP||'today');

  // ── 1. VAT PERIOD SUMMARY ────────────────────────────────────────
  var summaryHeaders=['Metric','Amount'];
  var summaryRows=[
    ['Period',periodLabel],
    ['Total Orders',String(orders)],
    ['Total Invoice Sales (Incl. VAT)',fmt(gross)],
    ['Shipping / Delivery Amount',fmt(shipping)],
    ['VATable Sales (Sales − Shipping)',fmt(vatableSales)],
    ['VAT Amount (15/115 of VATable)',fmt(vatCollected)],
    ['Sales Excluding VAT',fmt(exVAT)],
    ['Refunds Issued',fmt(refundAmt)],
    ['VAT on Refunds',fmt(refundVAT)],
    ['Net VAT Payable',fmt(netVAT)],
  ];

  // ── 2. PAYMENT METHOD BREAKDOWN ──────────────────────────────────
  var pmHeaders=['Payment Method','Orders','Total (Incl. VAT)','VAT Portion'];
  var pmRows=byMethod.map(function(r){
    var vat=Math.round((r.total||0)*15/115*100)/100;
    return[r.method,r.count,fmt(r.total),fmt(vat)];
  });
  var pmRowsNum=byMethod.map(function(r){
    return[r.method,r.count,(r.total||0).toFixed(2),(Math.round((r.total||0)*15/115*100)/100).toFixed(2)];
  });

  // ── 3. PRODUCT VAT REPORT ─────────────────────────────────────────
  var prodVATHeaders=['Product','Qty Sold','Total Sales (Incl.)','VAT Portion'];
  var prodVATRows=prods.map(function(p){
    var vat=Math.round((p.total||0)*15/115*100)/100;
    return[p.name,p.qty||0,fmt(p.total||0),fmt(vat)];
  });
  var prodVATRowsNum=prods.map(function(p){
    return[p.name,p.qty||0,(p.total||0).toFixed(2),(Math.round((p.total||0)*15/115*100)/100).toFixed(2)];
  });

  // ── 4. REFUND VAT REPORT ──────────────────────────────────────────
  var refHeaders=['Date','Order Ref','Refund Amount','VAT Portion (15%)','Reason'];
  var refRows=refundRows.map(function(r){
    return[r.date,r.order_ref,fmt(r.amount||0),fmt(r.vat||0),r.reason||'—'];
  });
  var refRowsNum=refundRows.map(function(r){
    return[r.date,r.order_ref,(r.amount||0).toFixed(2),(r.vat||0).toFixed(2),r.reason||'—'];
  });

  return el('div',{},[

    // ── SECTION 1: Period Summary ──────────────────────────────────
    el('div',{cls:'hrep-card'},[
      el('h3',{cls:'hrep-title'},['VAT Period Summary — '+periodLabel]),
      el('div',{cls:'hsumcards',style:{marginBottom:'12px'}},[
        scard('Total Invoice Sales',fmt(gross),orders+' orders'),
        scard('Shipping Excluded',fmt(shipping),'not subject to VAT'),
        scard('VATable Sales',fmt(vatableSales),'products only'),
        scard('VAT Collected (15%)',fmt(vatCollected),'on product sales'),
        scard('Sales Ex-VAT',fmt(exVAT),'ex-VAT revenue'),
        scard('Net VAT Payable',fmt(netVAT),refundAmt>0?'after '+fmt(refundVAT)+' refund VAT':'no refunds',netVAT>0?'':''),
      ]),
      // PIE CHART — VAT breakdown
      buildPieChart('VAT Breakdown',[
        {label:'Ex-VAT Revenue',val:exVAT,color:'#3b82f6'},
        {label:'VAT Collected',val:vatCollected,color:'#22c55e'},
        {label:'Shipping',val:shipping,color:'#f59e0b'},
        refundVAT>0?{label:'Refund VAT',val:refundVAT,color:'#ef4444'}:null,
      ].filter(function(s){return s&&s.val>0;})),
      el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},summaryHeaders.map(th))]),
        el('tbody',{},summaryRows.map(function(r){
          var isTotal=r[0]==='Net VAT Payable';
          return el('tr',{style:isTotal?{fontWeight:'700',background:'#f0fdf4',borderTop:'2px solid #16a34a'}:{}},[
            td(el('span',{style:isTotal?{fontWeight:'700'}:{}},[r[0]])),
            td(el('span',{style:isTotal?{fontWeight:'700',color:'#16a34a'}:{}},[r[1]])),
          ]);
        })),
      ]),
      exportBar(
        function(){dlCSV('vat-summary-'+S.rpP+'.csv',summaryHeaders,summaryRows);},
        function(){dlExcel('vat-summary-'+S.rpP+'.xls',summaryHeaders,summaryRows);},
        function(){dlPDF('VAT Period Summary — '+periodLabel,summaryHeaders,summaryRows);}
      ),
    ]),

    // ── SECTION 2: Daily Breakdown ────────────────────────────────
    el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
      el('h3',{cls:'hrep-title'},['Daily VAT Breakdown']),
      // BAR CHART — daily VAT
      buildHBarChart(daily.slice(0,10).map(function(day){
        var vat=Math.round(((day.total||0)-(day.shipping||0))*15/115*100)/100;
        return{label:day.date,val:vat};
      }),10),
      daily.length?el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},['Date','Orders','Total Sales','Shipping','VATable Sales','Ex-VAT','VAT (15%)'].map(th))]),
        el('tbody',{},daily.map(function(day){
          var ship=day.shipping||0;
          var vatable=Math.round(((day.total||0)-ship)*100)/100;
          var vat=Math.round(vatable*15/115*100)/100;
          var ex=Math.round((vatable-vat)*100)/100;
          return el('tr',{},[
            td(day.date),td(String(day.count||0)),td(fmt(day.total||0)),
            td(fmt(ship)),td(fmt(vatable)),td(fmt(ex)),
            td(el('strong',{},[fmt(vat)])),
          ]);
        })),
        el('tfoot',{},[el('tr',{style:{fontWeight:'700',background:'#f9fafb'}},[
          td('TOTAL'),td(String(orders)),td(fmt(gross)),td(fmt(shipping)),
          td(fmt(vatableSales)),td(fmt(exVAT)),
          td(el('strong',{style:{color:'#16a34a'}},[fmt(vatCollected)]))
        ])]),
      ]):el('p',{cls:'hpage-meta'},['No daily data available.']),
      exportBar(
        function(){var rows=daily.map(function(d){var ship=d.shipping||0;var vt=Math.round(((d.total||0)-ship)*100)/100;var v=Math.round(vt*15/115*100)/100;return[d.date,d.count||0,fmt(d.total||0),fmt(ship),fmt(vt),fmt(vt-v),fmt(v)];});dlCSV('vat-daily-'+S.rpP+'.csv',['Date','Orders','Total Sales','Shipping','VATable Sales','Ex-VAT','VAT'],rows);},
        function(){var rows=daily.map(function(d){var ship=d.shipping||0;var vt=Math.round(((d.total||0)-ship)*100)/100;var v=Math.round(vt*15/115*100)/100;return[d.date,d.count||0,(d.total||0).toFixed(2),ship.toFixed(2),vt.toFixed(2),(vt-v).toFixed(2),v.toFixed(2)];});dlExcel('vat-daily-'+S.rpP+'.xls',['Date','Orders','Total Sales','Shipping','VATable Sales','Ex-VAT','VAT'],rows);},
        function(){var rows=daily.map(function(d){var ship=d.shipping||0;var vt=Math.round(((d.total||0)-ship)*100)/100;var v=Math.round(vt*15/115*100)/100;return[d.date,d.count||0,fmt(d.total||0),fmt(ship),fmt(vt),fmt(vt-v),fmt(v)];});dlPDF('Daily VAT Breakdown — '+periodLabel,['Date','Orders','Total Sales','Shipping','VATable Sales','Ex-VAT','VAT'],rows);}
      ),
    ]),

    // ── SECTION 3: Payment Method Breakdown ───────────────────────
    el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
      el('h3',{cls:'hrep-title'},['💳 VAT by Payment Method']),
      byMethod.length?el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},pmHeaders.map(th))]),
        el('tbody',{},byMethod.map(function(r){
          var vat=Math.round((r.total||0)*15/115*100)/100;
          return el('tr',{},[td(r.method),td(String(r.count)),td(fmt(r.total)),td(el('strong',{},[fmt(vat)]))]);
        })),
        el('tfoot',{},[el('tr',{style:{fontWeight:'700',background:'#f9fafb'}},[
          td('TOTAL'),td(String(orders)),td(fmt(gross)),td(el('strong',{style:{color:'#16a34a'}},[fmt(vatCollected)]))
        ])]),
      ]):el('p',{cls:'hpage-meta'},['No payment data.']),
      exportBar(
        function(){dlCSV('vat-by-method-'+S.rpP+'.csv',pmHeaders,pmRows);},
        function(){dlExcel('vat-by-method-'+S.rpP+'.xls',pmHeaders,pmRowsNum);},
        function(){dlPDF('VAT by Payment Method — '+periodLabel,pmHeaders,pmRows);}
      ),
    ]),

    // ── SECTION 4: Product VAT Report ────────────────────────────
    el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
      el('h3',{cls:'hrep-title'},['🏷 Product VAT Report']),
      prods.length?el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},prodVATHeaders.map(th))]),
        el('tbody',{},prods.map(function(p){
          var vat=Math.round((p.total||0)*15/115*100)/100;
          return el('tr',{},[td(p.name),td(String(p.qty||0)),td(fmt(p.total||0)),td(el('strong',{},[fmt(vat)]))]);
        })),
        el('tfoot',{},[el('tr',{style:{fontWeight:'700',background:'#f9fafb'}},[
          td('TOTAL'),
          td(String(prods.reduce(function(s,p){return s+(p.qty||0);},0))),
          td(fmt(prods.reduce(function(s,p){return s+(p.total||0);},0))),
          td(el('strong',{style:{color:'#16a34a'}},[fmt(prods.reduce(function(s,p){return s+Math.round((p.total||0)*15/115*100)/100;},0))])),
        ])]),
      ]):el('p',{cls:'hpage-meta'},['No product sales data for this period.']),
      exportBar(
        function(){dlCSV('vat-products-'+S.rpP+'.csv',prodVATHeaders,prodVATRows);},
        function(){dlExcel('vat-products-'+S.rpP+'.xls',prodVATHeaders,prodVATRowsNum);},
        function(){dlPDF('Product VAT Report — '+periodLabel,prodVATHeaders,prodVATRows);}
      ),
    ]),

    // ── SECTION 5: Refund VAT Report ──────────────────────────────
    el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
      el('h3',{cls:'hrep-title'},['↩ Refund VAT Report']),
      refundRows.length?el('div',{},[
        el('div',{cls:'hsumcards',style:{marginBottom:'10px'}},[
          scard('Total Refunded',fmt(refundAmt),'this period',refundAmt>0?'warn':''),
          scard('VAT on Refunds',fmt(refundVAT),'deductible',refundVAT>0?'warn':''),
          scard('Net VAT Impact',fmt(netVAT),'VAT payable after refunds'),
        ]),
        el('table',{cls:'htbl'},[
          el('thead',{},[el('tr',{},refHeaders.map(th))]),
          el('tbody',{},refundRows.map(function(r){
            return el('tr',{},[td(r.date),td(r.order_ref),td(fmt(r.amount||0)),td(el('strong',{style:{color:'#dc2626'}},['-'+fmt(r.vat||0)])),td(r.reason||'—')]);
          })),
          el('tfoot',{},[el('tr',{style:{fontWeight:'700',background:'#fff5f5'}},[
            td('TOTAL'),td(''),td(fmt(refundAmt)),td(el('strong',{style:{color:'#dc2626'}},['-'+fmt(refundVAT)])),td(''),
          ])]),
        ]),
      ]):el('p',{cls:'hpage-meta'},['No refunds recorded for this period.']),
      refundRows.length?exportBar(
        function(){dlCSV('vat-refunds-'+S.rpP+'.csv',refHeaders,refRowsNum);},
        function(){dlExcel('vat-refunds-'+S.rpP+'.xls',refHeaders,refRowsNum);},
        function(){dlPDF('Refund VAT Report — '+periodLabel,refHeaders,refRows);}
      ):null,
    ]),

  ]);
}

// ── PROFIT REPORT ────────────────────────────────────────────────
function buildProfitReport(){
  var d=S.reports;
  if(!d)return el('div',{cls:'hempty2'},['No data.']);
  var t=d.totals||{};
  var prods=d.top_products||[];
  var periodLabel=d.from&&d.to?d.from.slice(0,10)+' – '+d.to.slice(0,10):(S.rpP||'today');

  // Match products with inventory cost data
  var costMap={};
  (S.inv||[]).forEach(function(i){costMap[i.name]=costMap[i.name]||i.cost||0;});

  var rows=prods.map(function(p){
    var cost=costMap[p.name]||0;
    var salesVal=p.total||0;
    var costVal=cost*(p.qty||0);
    var profit=salesVal-costVal;
    var pct=salesVal>0?Math.round(profit/salesVal*100):0;
    return{name:p.name,qty:p.qty||0,salesVal:salesVal,costVal:costVal,profit:profit,pct:pct};
  });
  rows.sort(function(a,b){return b.profit-a.profit;});

  var totSales=rows.reduce(function(s,r){return s+r.salesVal;},0);
  var totCost=rows.reduce(function(s,r){return s+r.costVal;},0);
  var totProfit=totSales-totCost;
  var totPct=totSales>0?Math.round(totProfit/totSales*100):0;

  var headers=['Product','Qty Sold','Sales Value','Cost Value','Profit','Profit %'];
  var expRows=rows.map(function(r){return[r.name,r.qty,r.salesVal.toFixed(2),r.costVal.toFixed(2),r.profit.toFixed(2),r.pct+'%'];});

  return el('div',{},[
    el('div',{cls:'hsumcards'},[
      scard('Total Sales',fmt(totSales),periodLabel),
      scard('Cost of Goods',fmt(totCost),'estimated from inventory costs'),
      scard('Gross Profit',fmt(totProfit),totPct+'% margin',totProfit>0?'ok':'warn'),
    ]),
    el('p',{style:{fontSize:'11px',color:'#9ca3af',margin:'4px 0 10px'}},['Note: Cost values are estimates based on current inventory cost prices. Ensure costs are up to date in the Inventory report.']),
    el('div',{cls:'hrep-card'},[
      el('h3',{cls:'hrep-title'},['Profit by Product — '+periodLabel]),
      // ── COLORFUL PROFIT BAR CHART ──
      (function(){
        var top5=rows.slice(0,8);
        if(!top5.length)return el('div',{});
        var maxVal=Math.max.apply(null,top5.map(function(r){return Math.abs(r.profit);}));
        var colors=['#22c55e','#3b82f6','#f59e0b','#8b5cf6','#ec4899','#06b6d4','#f97316','#14b8a6'];
        var chart=D.createElement('div');
        chart.style.cssText='margin-bottom:16px;padding:12px 0;';
        top5.forEach(function(r,i){
          var pct=maxVal>0?Math.abs(r.profit)/maxVal*100:0;
          var c=r.profit>=0?colors[i%colors.length]:'#ef4444';
          var bar=D.createElement('div');
          bar.style.cssText='display:flex;align-items:center;gap:10px;margin-bottom:8px;';
          bar.innerHTML='<div style="width:120px;font-size:11px;color:#6b7280;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'+r.name.substring(0,18)+'</div>'
            +'<div style="flex:1;height:24px;background:#f3f4f6;border-radius:6px;overflow:hidden;"><div style="width:'+pct+'%;height:100%;background:'+c+';border-radius:6px;transition:width .5s;min-width:2px;"></div></div>'
            +'<div style="min-width:70px;font-size:12px;font-weight:700;color:'+(r.profit>=0?'#16a34a':'#dc2626')+';">'+fmt(r.profit)+'</div>';
          chart.appendChild(bar);
        });
        return chart;
      })(),
      rows.length?el('div',{},[
        el('table',{cls:'htbl'},[
          el('thead',{},[el('tr',{},headers.map(th))]),
          el('tbody',{},rows.map(function(r){
            var profColor=r.profit>0?'#16a34a':r.profit<0?'#dc2626':'#6b7280';
            return el('tr',{},[
              td(r.name),td(String(r.qty)),td(fmt(r.salesVal)),td(fmt(r.costVal)),
              td(el('strong',{style:{color:profColor}},[fmt(r.profit)])),
              td(el('span',{style:{color:profColor,fontWeight:'600'}},[r.pct+'%'])),
            ]);
          })),
          el('tfoot',{},[el('tr',{style:{fontWeight:'700',background:'#f9fafb'}},[
            td('TOTAL'),td(''),td(fmt(totSales)),td(fmt(totCost)),
            td(el('strong',{style:{color:totProfit>0?'#16a34a':'#dc2626'}},[fmt(totProfit)])),
            td(el('strong',{style:{color:totProfit>0?'#16a34a':'#dc2626'}},[totPct+'%'])),
          ])]),
        ]),
        exportBar(
          function(){dlCSV('profit-report-'+S.rpP+'.csv',headers,expRows);},
          function(){dlExcel('profit-report-'+S.rpP+'.xls',headers,expRows);},
          function(){dlPDF('Profit Report — '+periodLabel,headers,expRows);}
        ),
      ]):el('p',{cls:'hpage-meta'},['No product sales data. Ensure inventory costs are set.']),
    ]),
  ]);
}

// ── MONTHLY BUSINESS SUMMARY ──────────────────────────────────────
function buildMonthlyReport(){
  var d=S.reports;
  if(!d)return el('div',{cls:'hempty2'},['No data.']);
  var t=d.totals||{};
  var periodLabel=d.from&&d.to?d.from.slice(0,10)+' – '+d.to.slice(0,10):(S.rpP||'today');

  var totalSales   = t.sales||0;
  var shipping     = d.shipping_total||0;
  var vatableSales = Math.round((totalSales-shipping)*100)/100;
  var vatAmount    = Math.round(vatableSales*15/115*100)/100;
  var exVAT        = Math.round((vatableSales-vatAmount)*100)/100;
  var refunds      = t.refunds||0;
  var netSales     = totalSales-refunds;
  var orders       = t.count||0;

  // COGS from inventory
  var prods=d.top_products||[];
  var costMap={};
  (S.inv||[]).forEach(function(i){costMap[i.name]=costMap[i.name]||i.cost||0;});
  var cogs=prods.reduce(function(s,p){return s+(costMap[p.name]||0)*(p.qty||0);},0);
  var grossProfit=netSales-shipping-cogs;

  // Stock value from inventory
  var stockCostVal=(S.inv||[]).reduce(function(s,i){return s+(i.stock_value||0);},0);
  var stockRetailVal=(S.inv||[]).reduce(function(s,i){return s+(i.retail_value||0);},0);

  // Payment breakdown
  var cashMethods=['cash'];
  var cardMethods=['card','swipe','card_swipe'];
  var eftMethods=['eft','bacs'];
  function pmTotal(ids){return (d.by_method||[]).filter(function(r){return ids.some(function(id){return(r.method||'').toLowerCase().includes(id);});}).reduce(function(s,r){return s+(r.total||0);},0);}
  var cashSales=pmTotal(cashMethods);
  var cardSales=pmTotal(cardMethods);
  var eftSales=pmTotal(eftMethods);
  var otherSales=totalSales-cashSales-cardSales-eftSales;

  var summaryData=[
    {label:'SALES',isHeader:true},
    {label:'Total Invoice Sales',val:fmt(totalSales),note:orders+' orders'},
    {label:'Cash Sales',val:fmt(cashSales)},
    {label:'Card / Swipe Sales',val:fmt(cardSales)},
    {label:'EFT Sales',val:fmt(eftSales)},
    {label:'Other / Wallet Sales',val:fmt(otherSales)},
    {label:'Delivery Fees',val:fmt(shipping)},
    {label:'Refunds Issued',val:'-'+fmt(refunds)},
    {label:'Net Sales',val:fmt(netSales),isTotal:true},
    {label:''},
    {label:'VAT',isHeader:true},
    {label:'VATable Sales (excl. shipping)',val:fmt(vatableSales)},
    {label:'VAT Amount (15%)',val:fmt(vatAmount)},
    {label:'Sales Excl. VAT',val:fmt(exVAT)},
    {label:''},
    {label:'PROFIT (ESTIMATED)',isHeader:true},
    {label:'Net Sales',val:fmt(netSales)},
    {label:'Shipping Deducted',val:'-'+fmt(shipping)},
    {label:'Cost of Goods Sold (est.)',val:'-'+fmt(cogs)},
    {label:'Gross Profit (est.)',val:fmt(grossProfit),isTotal:true,profitColor:grossProfit>0?'#16a34a':'#dc2626'},
    {label:''},
    {label:'INVENTORY',isHeader:true},
    {label:'Stock Cost Value',val:fmt(stockCostVal)},
    {label:'Stock Retail Value',val:fmt(stockRetailVal)},
    {label:'Potential Margin',val:fmt(stockRetailVal-stockCostVal)},
  ];

  var expHeaders=['Metric','Value','Note'];
  var expRows=summaryData.filter(function(r){return r.val;}).map(function(r){return[r.label,r.val,r.note||''];});

  return el('div',{},[
    el('div',{cls:'hsumcards'},[
      scard('Net Sales',fmt(netSales),orders+' orders'),
      scard('VAT Payable',fmt(vatAmount),'on product sales'),
      scard('Gross Profit (est.)',fmt(grossProfit),grossProfit>0?Math.round(grossProfit/netSales*100)+'% margin':'',grossProfit>0?'ok':'warn'),
      scard('Stock Value',fmt(stockCostVal),'at cost price'),
    ]),
    el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
      el('h3',{cls:'hrep-title'},['📅 Monthly Business Summary — '+periodLabel]),
      el('p',{style:{fontSize:'11px',color:'#9ca3af',marginBottom:'10px'}},['Profit figures are estimates based on current inventory cost prices.']),
      el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},[th('Metric'),th('Amount'),th('Notes')])]),
        el('tbody',{},summaryData.map(function(r){
          if(!r.label)return el('tr',{},[td(''),td(''),td('')]);
          if(r.isHeader)return el('tr',{style:{background:'#f0f9ff'}},[
            el('td',{colSpan:'3',style:{fontWeight:'800',fontSize:'11px',letterSpacing:'1px',textTransform:'uppercase',color:'#2563eb',padding:'8px 12px'}},[r.label]),
          ]);
          return el('tr',{style:r.isTotal?{fontWeight:'700',background:'#f9fafb',borderTop:'2px solid #e2e8f0'}:{}},[
            td(r.label),
            td(el('span',{style:r.profitColor?{color:r.profitColor,fontWeight:'700'}:r.isTotal?{fontWeight:'700'}:{}},[r.val||''])),
            td(el('span',{style:{fontSize:'11px',color:'#9ca3af'}},[r.note||''])),
          ]);
        })),
      ]),
      exportBar(
        function(){dlCSV('monthly-summary-'+S.rpP+'.csv',expHeaders,expRows);},
        function(){dlExcel('monthly-summary-'+S.rpP+'.xls',expHeaders,expRows);},
        function(){dlPDF('Monthly Business Summary — '+periodLabel,expHeaders,expRows);}
      ),
    ]),
  ]);
}

// ── INVENTORY REPORT (PIN-protected) ─────────────────────────────
function buildInventoryReport(){
  if(S.loadI)return el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Loading inventory...']);
  if(!S.inv.length){fetchInv();return el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Loading...']);}

  // ── Filter / sort state (persisted on S so it survives re-renders) ──
  if(!S.invF) S.invF={q:'',cat:'All',sort:'name',dir:'asc',view:'all'};
  var F=S.invF;

  // ── Collect unique categories ──
  var catSet={};
  S.inv.forEach(function(i){
    (i.categories||'').split(',').forEach(function(c){
      var t=c.trim();if(t)catSet[t]=true;
    });
  });
  var cats=['All'].concat(Object.keys(catSet).sort());

  // ── Apply filters ──
  var items=S.inv.filter(function(i){
    var matchQ=!F.q||i.name.toLowerCase().includes(F.q.toLowerCase())||(i.sku||'').toLowerCase().includes(F.q.toLowerCase());
    var matchCat=F.cat==='All'||(i.categories||'').toLowerCase().includes(F.cat.toLowerCase());
    var matchView=F.view==='all'||(F.view==='low'&&i.stock_qty>0&&i.stock_qty<=5)||(F.view==='oos'&&i.stock_qty<=0);
    return matchQ&&matchCat&&matchView;
  });

  // ── Sort ──
  items=items.slice().sort(function(a,b){
    var av,bv;
    if(F.sort==='name'){av=(a.name||'').toLowerCase();bv=(b.name||'').toLowerCase();}
    else if(F.sort==='qty'){av=a.stock_qty||0;bv=b.stock_qty||0;}
    else if(F.sort==='retail'){av=a.retail_value||0;bv=b.retail_value||0;}
    else if(F.sort==='profit'){av=(a.price||0)-(a.cost||0);bv=(b.price||0)-(b.cost||0);}
    else if(F.sort==='cost_val'){av=a.stock_value||0;bv=b.stock_value||0;}
    else{av=a[F.sort]||0;bv=b[F.sort]||0;}
    if(av<bv)return F.dir==='asc'?-1:1;
    if(av>bv)return F.dir==='asc'?1:-1;
    return 0;
  });

  // ── Summary totals ──
  var tc=0,tr=0,tq=0,tp=0,low=0,oos=0;
  items.forEach(function(i){
    tc+=i.stock_value||0;tr+=i.retail_value||0;tq+=i.stock_qty||0;
    tp+=(i.price||0)-(i.cost||0);
    if(i.stock_qty>0&&i.stock_qty<=5)low++;
    if(i.stock_qty<=0)oos++;
  });

  // ── Sort header helper ──
  function sortTh(label,key){
    var active=F.sort===key;
    var arrow=active?(F.dir==='asc'?' ↑':' ↓'):'';
    var h=D.createElement('th');
    h.style.cssText='cursor:pointer;user-select:none;white-space:nowrap;'+(active?'color:#2563eb;':'');
    h.textContent=label+arrow;
    h.addEventListener('click',function(){
      if(F.sort===key){F.dir=F.dir==='asc'?'desc':'asc';}
      else{F.sort=key;F.dir='asc';}
      S.invF=F;
      var wrap=D.getElementById('hinv-wrap');
      if(wrap){wrap.innerHTML='';wrap.appendChild(buildInventoryReport());}
    });
    return h;
  }

  // ── Editable cost cell ──
  function costCell(i){
    var cell=D.createElement('td');
    var inp=D.createElement('input');
    inp.type='number';inp.min='0';inp.step='0.01';
    inp.value=(i.cost||0).toFixed(2);
    inp.style.cssText='width:70px;border:1px solid #e2e8f0;border-radius:5px;padding:3px 5px;font-size:12px;font-family:inherit;text-align:right;';
    inp.addEventListener('keydown',function(e){e.stopPropagation();});
    inp.addEventListener('change',function(){
      var newCost=parseFloat(this.value)||0;
      var oldCost=i.cost;
      i.cost=newCost;
      i.stock_value=newCost*(i.stock_qty||0);
      // Update profit cell in same row
      var row=cell.parentElement;
      if(row){
        var profitCell=row.querySelector('[data-profit]');
        if(profitCell)profitCell.textContent=fmt((i.price||0)-newCost);
        var costValCell=row.querySelector('[data-costval]');
        if(costValCell)costValCell.textContent=fmt(i.stock_value);
      }
      // Save to server
      api('/inventory-cost/'+i.id,{method:'PUT',body:JSON.stringify({cost:newCost})}).then(function(r){
        if(r.success){toast('Cost updated','ok');}
        else{i.cost=oldCost;inp.value=oldCost.toFixed(2);toast('Save failed','err');}
      }).catch(function(e){i.cost=oldCost;inp.value=oldCost.toFixed(2);toast('Error: '+e.message,'err');});
    });
    cell.appendChild(inp);
    return cell;
  }

  // ── Build table row ──
  function buildRow(i){
    var profit=(i.price||0)-(i.cost||0);
    var profitColor=profit>0?'#16a34a':profit<0?'#dc2626':'#6b7280';
    var rowStyle=i.stock_qty<=0?{background:'#fff5f5'}:i.stock_qty<=5?{background:'#fffbeb'}:{};
    var row=el('tr',{style:rowStyle},[
      td(el('div',{},[
        el('div',{style:{fontWeight:'600',fontSize:'12px'}},[i.name]),
        i.categories?el('div',{style:{fontSize:'10px',color:'#9ca3af',marginTop:'1px'}},[i.categories]):null,
      ])),
      td(i.attributes||'—'),
      td(el('code',{style:{fontSize:'11px'}},[i.sku||'—'])),
      td(fmt(i.price)),
    ]);
    row.appendChild(costCell(i));
    var qtyTd=el('td',{},[el('b',{style:{color:i.stock_qty<=0?'#dc2626':i.stock_qty<=5?'#d97706':'#16a34a'}},[i.stock_qty==null?'∞':String(i.stock_qty)])]);
    row.appendChild(qtyTd);
    var cvTd=D.createElement('td');cvTd.setAttribute('data-costval','1');cvTd.textContent=fmt(i.stock_value||0);row.appendChild(cvTd);
    var rvTd=el('td',{},[fmt(i.retail_value||0)]);row.appendChild(rvTd);
    var prTd=D.createElement('td');prTd.setAttribute('data-profit','1');
    prTd.style.cssText='font-weight:700;color:'+profitColor+';';
    prTd.textContent=fmt(profit);
    row.appendChild(prTd);
    return row;
  }

  // ── Export data ──
  var headers=['Product','Category','Variant','SKU','Price','Cost','Qty','Cost Value','Retail Value','Profit'];
  var rows=items.map(function(i){return[i.name,i.categories||'',i.attributes||'—',i.sku||'—',i.price||0,i.cost||0,i.stock_qty||0,(i.stock_value||0).toFixed(2),(i.retail_value||0).toFixed(2),((i.price||0)-(i.cost||0)).toFixed(2)];});

  // ── Control bar ──
  function mkSel(opts,val,onChange){
    var s=D.createElement('select');
    s.className='hsel';s.style.cssText='font-size:12px;padding:5px 8px;min-width:120px;';
    opts.forEach(function(o){
      var opt=D.createElement('option');opt.value=o.v;opt.textContent=o.l;if(o.v===val)opt.selected=true;
      s.appendChild(opt);
    });
    s.addEventListener('change',function(){onChange(this.value);});
    return s;
  }

  var searchInp=D.createElement('input');
  searchInp.className='hinp';searchInp.placeholder='Search product or SKU…';
  searchInp.value=F.q;searchInp.style.cssText='flex:1;min-width:160px;font-size:12px;';
  searchInp.addEventListener('keydown',function(e){e.stopPropagation();});
  var searchTimer=null;
  searchInp.addEventListener('input',function(){
    clearTimeout(searchTimer);var v=this.value;
    searchTimer=setTimeout(function(){F.q=v;S.invF=F;var wrap=D.getElementById('hinv-wrap');if(wrap){wrap.innerHTML='';wrap.appendChild(buildInventoryReport());}},250);
  });

  var catSel=mkSel(cats.map(function(c){return{v:c,l:c};}),F.cat,function(v){F.cat=v;S.invF=F;var wrap=D.getElementById('hinv-wrap');if(wrap){wrap.innerHTML='';wrap.appendChild(buildInventoryReport());}});

  var sortSel=mkSel([
    {v:'name',l:'Sort: Name'},{v:'qty',l:'Sort: Qty ↑'},{v:'retail',l:'Sort: Retail Value'},{v:'profit',l:'Sort: Profit'},{v:'cost_val',l:'Sort: Cost Value'},
  ],F.sort,function(v){F.sort=v;F.dir='asc';S.invF=F;var wrap=D.getElementById('hinv-wrap');if(wrap){wrap.innerHTML='';wrap.appendChild(buildInventoryReport());}});

  var dirBtn=el('button',{cls:'hbtn',style:{fontSize:'12px',padding:'5px 10px'},onClick:function(){
    F.dir=F.dir==='asc'?'desc':'asc';S.invF=F;var wrap=D.getElementById('hinv-wrap');if(wrap){wrap.innerHTML='';wrap.appendChild(buildInventoryReport());}
  }},[F.dir==='asc'?'↑ Asc':'↓ Desc']);

  var viewSel=mkSel([{v:'all',l:'All Stock'},{v:'low',l:'⚠ Low Stock (≤5)'},{v:'oos',l:'🚫 Out of Stock'}],F.view,function(v){F.view=v;S.invF=F;var wrap=D.getElementById('hinv-wrap');if(wrap){wrap.innerHTML='';wrap.appendChild(buildInventoryReport());}});

  var refreshBtn=el('button',{cls:'hbtn',style:{fontSize:'12px'},onClick:function(){
    S.inv=[];S.invF=null;fetchInv();
    var wrap=D.getElementById('hinv-wrap');if(wrap){wrap.innerHTML='';wrap.appendChild(el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Refreshing...']));}
  }},['Refresh']);

  var controlBar=el('div',{style:{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'center',marginBottom:'12px',padding:'10px',background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0'}},[
    searchInp,catSel,sortSel,dirBtn,viewSel,refreshBtn,
  ]);

  // ── Main table ──
  var thead=D.createElement('thead');
  var hrow=D.createElement('tr');
  [['Product/Category','name'],['Variant',''],['SKU',''],['Price',''],['Cost',''],['Qty','qty'],['Cost Value','cost_val'],['Retail Value','retail'],['Profit','profit']].forEach(function(h){
    if(h[1])hrow.appendChild(sortTh(h[0],h[1]));
    else{var t=D.createElement('th');t.textContent=h[0];hrow.appendChild(t);}
  });
  thead.appendChild(hrow);

  var tbody=D.createElement('tbody');
  items.forEach(function(i){tbody.appendChild(buildRow(i));});

  var tfoot=D.createElement('tfoot');
  var frow=D.createElement('tr');frow.style.cssText='font-weight:700;background:#f9fafb;';
  ['TOTAL','','','','',String(tq),fmt(tc),fmt(tr),fmt(tp)].forEach(function(v,idx){
    var t=D.createElement('td');t.textContent=v;
    if(idx===8){t.style.color=tp>0?'#16a34a':tp<0?'#dc2626':'inherit';}
    frow.appendChild(t);
  });
  tfoot.appendChild(frow);

  var table=D.createElement('table');table.className='htbl';
  table.appendChild(thead);table.appendChild(tbody);table.appendChild(tfoot);

  var resultInfo=el('div',{style:{fontSize:'11px',color:'#6b7280',marginBottom:'6px'}},[
    'Showing '+items.length+' of '+S.inv.length+' SKUs'+(F.cat!=='All'?' in '+F.cat:'')+(F.q?' matching "'+F.q+'"':''),
  ]);

  return el('div',{id:'hinv-wrap'},[
    el('div',{cls:'hsumcards'},[
      scard('SKUs Shown',String(items.length),'of '+S.inv.length+' total'),
      scard('Total Units',tq.toLocaleString(),'in stock'),
      scard('Cost Value',fmt(tc),'total cost'),
      scard('Retail Value',fmt(tr),'at selling price'),
      scard('Gross Profit',fmt(tp),(tr>0?((tr-tc)/tr*100).toFixed(0)+'% margin':''),tp>0?'ok':'warn'),
      scard('Low Stock',String(low),'≤5 units',low>0?'warn':''),
    ]),
    // ── INVENTORY CHARTS ──
    el('div',{style:{display:'flex',gap:'16px',flexWrap:'wrap',marginBottom:'14px'}},[
      // Pie chart: Stock health
      buildPieChart('Stock Health',[
        {label:'In Stock',val:items.length-low-oos,color:'#22c55e'},
        {label:'Low Stock (≤5)',val:low,color:'#f59e0b'},
        {label:'Out of Stock',val:oos,color:'#ef4444'},
      ].filter(function(s){return s.val>0;})),
      // Bar chart: Top 8 products by retail value
      (function(){
        var top8=items.slice().sort(function(a,b){return(b.retail_value||0)-(a.retail_value||0);}).slice(0,8);
        var w=D.createElement('div');
        w.style.cssText='background:#fff;border:1.5px solid #e2e8f0;border-radius:12px;padding:20px;flex:1;min-width:280px;';
        w.innerHTML='<div style="font-size:13px;font-weight:700;margin-bottom:12px;">Top Products by Value</div>';
        w.appendChild(buildHBarChart(top8.map(function(p,i){return{label:p.name,val:p.retail_value||0};}),8));
        return w;
      })(),
    ]),
    exportBar(
      function(){dlCSV('inventory-'+new Date().toISOString().slice(0,10)+'.csv',headers,rows);},
      function(){dlExcel('inventory-'+new Date().toISOString().slice(0,10)+'.xls',headers,rows);},
      function(){dlPDF('Inventory Report — '+new Date().toLocaleDateString(),headers,rows);}
    ),
    el('div',{cls:'hrep-card'},[
      el('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px'}},[
        el('h3',{cls:'hrep-title',style:{marginBottom:'0'}},['Inventory'+(F.view==='low'?' — Low Stock':F.view==='oos'?' — Out of Stock':'')]),
      ]),
      controlBar,
      resultInfo,
      el('div',{cls:'htable-wrap'},[table]),
    ]),
  ]);
}

function showDailySummary(){
  var dateVal=new Date().toISOString().slice(0,10);
  var contentEl=el('div',{});
  function load(){
    contentEl.innerHTML='';
    contentEl.appendChild(el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Loading...']));
    api('/daily-summary?date='+encodeURIComponent(dateVal)).then(function(d){
      contentEl.innerHTML='';
      var cur=CFG.currency||'N$';
      function fv(n){return cur+' '+Number(n||0).toFixed(2);}
      var diff=d.refunds>0?' (after '+fv(d.refunds)+' refunds)':'';
      contentEl.appendChild(el('div',{},[
        el('div',{cls:'hsumcards'},[
          scard('Revenue',    fv(d.revenue), d.orders+' orders'+diff),
          scard('Cash',       fv(d.cash),    ''),
          scard('Card',       fv(d.card),    ''),
          scard('EFT',        fv(d.eft),     ''),
        ]),
        d.top_products&&d.top_products.length?el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
          el('h3',{cls:'hrep-title'},['Top Products Today']),
          el('table',{cls:'htbl'},[
            el('thead',{},[el('tr',{},[th('Product'),th('Units'),th('Revenue')])]),
            el('tbody',{},d.top_products.map(function(r){return el('tr',{},[td(r.name),td(String(r.qty)),td(fv(r.total))]);})),
          ]),
        ]):el('p',{style:{padding:'14px',color:'#9ca3af',fontSize:'13px'}},['No sales today yet.']),
        el('div',{cls:'hr-acts',style:{marginTop:'14px'}},[
          el('button',{cls:'hbtn hbtn-primary',onClick:function(){
            var w=window.open('','_blank','width=700,height=900');
            if(!w){toast('Allow popups to print','err');return;}
            var rows=d.top_products&&d.top_products.length?d.top_products.map(function(r){return '<tr><td>'+esc(r.name)+'</td><td>'+r.qty+'</td><td>'+fv(r.total)+'</td></tr>';}).join(''):'<tr><td colspan="3" style="text-align:center;color:#999">No sales</td></tr>';
            w.document.write('<!DOCTYPE html><html><head><title>Daily Summary '+esc(dateVal)+'</title><style>body{font-family:Arial,sans-serif;padding:30px;font-size:13px;}h2{margin-bottom:10px;}table{width:100%;border-collapse:collapse;margin-top:14px;}th,td{border:1px solid #ddd;padding:8px;text-align:left;}th{background:#f5f5f5;font-weight:700;}@media print{button{display:none}}</style></head><body>');
            w.document.write('<h2>Daily Sales Summary — '+esc(dateVal)+'</h2>');
            w.document.write('<table><tr><th>Metric</th><th>Amount</th></tr>');
            w.document.write('<tr><td>Total Revenue</td><td>'+fv(d.revenue)+'</td></tr>');
            w.document.write('<tr><td>Orders</td><td>'+d.orders+'</td></tr>');
            w.document.write('<tr><td>Cash Sales</td><td>'+fv(d.cash)+'</td></tr>');
            w.document.write('<tr><td>Card Sales</td><td>'+fv(d.card)+'</td></tr>');
            w.document.write('<tr><td>EFT Sales</td><td>'+fv(d.eft)+'</td></tr>');
            w.document.write('<tr><td>Other/Wallets</td><td>'+fv(d.other)+'</td></tr>');
            w.document.write('<tr><td>Refunds</td><td>'+fv(d.refunds)+'</td></tr>');
            w.document.write('</table>');
            w.document.write('<h3 style="margin-top:20px">Top Selling Products</h3><table><tr><th>Product</th><th>Units</th><th>Revenue</th></tr>'+rows+'</table>');
            w.document.write('<br><button onclick="window.print()">🖨 Print</button>');
            w.document.write('</body></html>');
            w.document.close();
          }},['🖨 Print Summary']),
        ]),
      ]));
    }).catch(function(e){contentEl.innerHTML='';contentEl.appendChild(el('p',{style:{color:'#dc2626',padding:'14px'}},['Error: '+e.message]));});
  }

  var datePicker=el('input',{type:'date',cls:'hinp',value:dateVal,style:{width:'160px'}});
  datePicker.addEventListener('change',function(){dateVal=datePicker.value;load();});
  datePicker.addEventListener('keydown',function(e){e.stopPropagation();});

  var body=el('div',{},[
    el('div',{style:{display:'flex',gap:'8px',alignItems:'center',marginBottom:'14px'}},[
      el('label',{cls:'hlbl',style:{margin:0}},['Date:']),
      datePicker,
      el('button',{cls:'hbtn',onClick:function(){load();}},['Load']),
    ]),
    contentEl,
  ]);
  load();
  openModal('Daily Sales Summary',body,'lg');
}
function rpCard(t,rows,hdrs,cells){return el('div',{cls:'hrep-card'},[el('h3',{cls:'hrep-title'},[t]),!rows.length?el('p',{cls:'hpage-meta'},['No data']):el('table',{cls:'htbl'},[el('thead',{},[el('tr',{},hdrs.map(th))]),el('tbody',{},rows.map(function(r){return el('tr',{},cells(r).map(td));}))])]);}
function barChart(daily){if(!daily.length)return[el('p',{cls:'hpage-meta'},['No data'])];var mx=Math.max.apply(null,daily.map(function(d){return d.total||0;}));return daily.slice(-14).map(function(d){var pct=mx>0?Math.round((d.total/mx)*100):0;return el('div',{cls:'hbar'},[el('div',{cls:'hbarbg'},[el('div',{cls:'hbarfill',style:{height:pct+'%'}},[])]),el('div',{cls:'hbarlbl'},[d.date?d.date.slice(5):''])]);}  );}

// ── SETTINGS ─────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════
// BUDGET & SALES TRACKER
// Financial year: March → February
// All figures ex-VAT, currency N$
// ═══════════════════════════════════════════════════════════════════

var BUDGET_MONTHS=['Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb'];
var BUDGET_FY_START=new Date().getMonth()>=2?new Date().getFullYear():new Date().getFullYear()-1; // Mar=2

function budgetPage(){
  var pin=CFG.budget_pin||'';

  // ── PIN gate ──────────────────────────────────────────────────
  if(!S.budgetAuth){
    var now=Date.now();
    var locked=S.budgetLockUntil>now;
    var remaining=locked?Math.ceil((S.budgetLockUntil-now)/1000):0;

    var entered='';
    var errEl=el('div',{style:{color:'#dc2626',fontSize:'12px',minHeight:'18px',textAlign:'center',marginTop:'6px'}},[]);
    var dotsEl=el('div',{style:{display:'flex',gap:'10px',justifyContent:'center',margin:'18px 0'}},[]);

    function updateDots(){
      dotsEl.innerHTML='';
      for(var i=0;i<6;i++){
        var d=D.createElement('div');
        d.style.cssText='width:14px;height:14px;border-radius:50%;border:2px solid #cbd5e1;background:'+(i<entered.length?'#1a1a2e':'transparent')+';transition:background .15s;';
        dotsEl.appendChild(d);
      }
    }
    updateDots();

    function tryPin(){
      if(!pin){// No PIN set — auto-authenticate
        S.budgetAuth=true;redraw();return;
      }
      if(entered===String(pin)){
        S.budgetAuth=true;S.budgetAttempts=0;
        loadBudgetData();
        redraw();
      } else {
        S.budgetAttempts=(S.budgetAttempts||0)+1;
        entered='';updateDots();
        if(S.budgetAttempts>=3){
          S.budgetLockUntil=Date.now()+300000; // 5 min
          errEl.textContent='Too many attempts. Locked for 5 minutes.';
          setTimeout(function(){if(S.page==='budget')redraw();},1000);
        } else {
          errEl.textContent='Incorrect PIN. '+(3-S.budgetAttempts)+' attempts remaining.';
        }
      }
    }

    var keypad=el('div',{style:{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'8px',maxWidth:'220px',margin:'0 auto'}},
      [1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(function(k){
        if(k===''){var e=D.createElement('div');return e;}
        var b=el('button',{style:{padding:'14px',fontSize:'18px',fontWeight:'600',borderRadius:'10px',border:'1.5px solid #e2e8f0',background:'#fff',cursor:'pointer',fontFamily:'inherit'}},
          [String(k)]);
        b.addEventListener('click',function(){
          if(locked)return;
          if(k==='⌫'){entered=entered.slice(0,-1);}
          else if(entered.length<6){entered+=String(k);}
          updateDots();
          if(entered.length>=4&&entered.length===String(pin).length)setTimeout(tryPin,120);
        });
        return b;
      })
    );

    var lockMsg=locked?el('div',{style:{color:'#dc2626',textAlign:'center',padding:'12px',fontSize:'13px'}},['🔒 Locked. Try again in '+remaining+'s.']):null;

    return el('div',{cls:'hpage',style:{display:'flex',alignItems:'center',justifyContent:'center'}},[
      el('div',{style:{background:'#fff',borderRadius:'16px',padding:'32px 28px',boxShadow:'0 8px 32px rgba(0,0,0,.12)',minWidth:'280px',textAlign:'center'}},[
        el('div',{style:{fontSize:'32px',marginBottom:'8px'}},['💼']),
        el('h2',{style:{fontSize:'18px',fontWeight:'700',marginBottom:'4px'}},['Budget & Sales Tracker']),
        el('p',{style:{fontSize:'12px',color:'#9ca3af',marginBottom:'16px'}},['Enter your owner PIN to access']),
        dotsEl,
        locked?lockMsg:keypad,
        errEl,
        !pin?el('p',{style:{fontSize:'11px',color:'#9ca3af',marginTop:'12px'}},['No PIN set. Go to Settings → Budget PIN to add one.']):null,
      ]),
    ]);
  }

  // ── Load data if needed ───────────────────────────────────────
  if(!S.budgetLoaded){loadBudgetData();return el('div',{cls:'hpage'},[el('div',{cls:'hloading'},[el('div',{cls:'hspinner'}),' Loading budget...'])]);}

  var BD=S.budget; // budget data object

  // ── Default budget data structure ─────────────────────────────
  function defaultBudget(){
    var z12=function(){return [0,0,0,0,0,0,0,0,0,0,0,0];};
    return {
      fy: BUDGET_FY_START,
      cos_rate: 46,
      revenue:  {budget:z12(), lastYear:z12()},
      expenses: [
        {name:'Rent',         budget:z12(), lastYear:z12()},
        {name:'Utilities',    budget:z12(), lastYear:z12()},
        {name:'Packaging',    budget:z12(), lastYear:z12()},
        {name:'Advertising',  budget:z12(), lastYear:z12()},
        {name:'Subscriptions',budget:z12(), lastYear:z12()},
        {name:'Other',        budget:z12(), lastYear:z12()},
      ],
      ownerDraw:   z12(),
      staffWages:  {budget:z12(), lastYear:z12()},
      newHire:     {title:'Marketing',salary:0,startMonth:0},
      dailySales:  {},
      dailyOverride:{},
    };
  }
  if(!BD||!BD.revenue) BD=S.budget=defaultBudget();

  // ── Actual sales per month from POS ──────────────────────────
  var actuals=new Array(12).fill(0);
  var salesData=S.budgetSalesData;
  if(salesData&&salesData.months){
    salesData.months.forEach(function(m,i){actuals[i]=m.total||0;});
  }

  // ── Current month index in FY (0=Mar … 11=Feb) ───────────────
  var now=new Date();
  var curYear=now.getFullYear();
  var curMon=now.getMonth(); // 0=Jan
  var fyMonths=[2,3,4,5,6,7,8,9,10,11,0,1]; // calendar month indices for Mar–Feb
  var curFYIdx=fyMonths.indexOf(curMon);
  if(curFYIdx===-1)curFYIdx=0;

  // ── Helpers ──────────────────────────────────────────────────
  function fmtN(n){return 'N$ '+(Math.round(n)||0).toLocaleString();}
  function sum(arr){return (arr||[]).reduce(function(a,b){return a+(parseFloat(b)||0);},0);}
  function pct(a,b){return b?Math.round(a/b*100):0;}

  function numInp(val,onchange,width){
    var i=D.createElement('input');
    i.type='number';i.min='0';i.step='1';i.value=Math.round(val||0);
    i.style.cssText='width:'+(width||72)+'px;border:1px solid #e2e8f0;border-radius:6px;padding:4px 6px;font-size:12px;font-family:inherit;text-align:right;';
    i.addEventListener('keydown',function(e){e.stopPropagation();});
    i.addEventListener('change',function(){onchange(parseFloat(this.value)||0);saveBudget();});
    return i;
  }

  function saveBudget(){
    api('/budget',{method:'POST',body:JSON.stringify(S.budget)}).catch(function(){});
  }

  // ── Progress bar for current month ───────────────────────────
  function buildProgressBar(){
    var monthBudget=BD.revenue.budget[curFYIdx]||0;
    if(!monthBudget)return null;

    // Get daily sales for current month
    var calMonth=fyMonths[curFYIdx];
    var calYear=calMonth<=1?curYear:curYear; // Jan/Feb are next calendar year if FY started last year
    if(calMonth<=1&&curMon>=2)calYear=BUDGET_FY_START+1;
    var ym=sprintf2('%04d-%02d',BD.fy||BUDGET_FY_START,(calMonth===0?12:calMonth===1?13:calMonth));
    // Use actual POS data if loaded
    var dailyData={};
    if(salesData&&salesData.months&&salesData.months[curFYIdx]){
      dailyData=salesData.months[curFYIdx].daily||{};
    }
    // Apply manual overrides
    var overrides=BD.dailyOverride||{};
    Object.keys(overrides).forEach(function(d){dailyData[d]=overrides[d];});

    var daysInMonth=new Date(curYear,calMonth+1,0).getDate();
    var todayDay=now.getDate();
    var salesSoFar=Object.keys(dailyData).reduce(function(s,k){return s+(dailyData[k]||0);},0);
    var daysElapsed=Math.max(1,todayDay);
    var daysLeft=daysInMonth-daysElapsed;
    var dailyAvgActual=salesSoFar/daysElapsed;
    var projectedFull=dailyAvgActual*daysInMonth;
    var dailyNeeded=daysLeft>0?(monthBudget-salesSoFar)/daysLeft:0;
    var prog=monthBudget>0?Math.min(100,salesSoFar/monthBudget*100):0;
    var onTrack=projectedFull>=monthBudget*0.95;
    var behind10=projectedFull<monthBudget*0.90;
    var behind20=projectedFull<monthBudget*0.80;
    var barColor=behind20?'#dc2626':behind10?'#f59e0b':onTrack?'#16a34a':'#2563eb';

    return el('div',{style:{background:'#fff',border:'1px solid #e2e8f0',borderRadius:'12px',padding:'14px 16px',marginBottom:'16px'}},[
      el('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px'}},[
        el('div',{style:{fontWeight:'700',fontSize:'13px'}},[BUDGET_MONTHS[curFYIdx]+' Progress']),
        el('div',{style:{fontSize:'12px',color:'#6b7280'}},[ fmtN(salesSoFar)+' of '+fmtN(monthBudget)+' ('+Math.round(prog)+'%)']),
      ]),
      el('div',{style:{background:'#f1f5f9',borderRadius:'8px',height:'12px',overflow:'hidden',marginBottom:'10px'}},[
        el('div',{style:{width:prog+'%',background:barColor,height:'100%',borderRadius:'8px',transition:'width .5s'}},[]),
      ]),
      el('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(140px,1fr))',gap:'8px'}},[
        el('div',{style:{fontSize:'11px',color:'#6b7280'}},[el('b',{},[fmtN(salesSoFar)]),' sales to date']),
        el('div',{style:{fontSize:'11px',color:'#6b7280'}},[el('b',{},[fmtN(projectedFull)]),' projected full month']),
        el('div',{style:{fontSize:'11px',color:'#6b7280'}},[el('b',{},[fmtN(dailyAvgActual)]),' daily avg actual']),
        el('div',{style:{fontSize:'11px',color:dailyNeeded>dailyAvgActual*1.2?'#dc2626':'#16a34a'}},[el('b',{},[fmtN(dailyNeeded)]),' daily avg needed']),
        el('div',{style:{fontSize:'11px',color:'#6b7280'}},[el('b',{},[String(daysLeft)]),' days remaining']),
      ]),
    ]);
  }

  function sprintf2(fmt,a,b){return fmt.replace('%04d',('0000'+a).slice(-4)).replace('%02d',('00'+b).slice(-2));}

  // ── TAB 1: Revenue & Gross Profit ─────────────────────────────
  function buildRevenue(){
    var rev=BD.revenue;
    var cosRate=(BD.cos_rate||46)/100;

    // Slider
    var sliderVal=0;
    var previewRow=new Array(12).fill(0).map(function(_,i){return rev.budget[i]||0;});

    var sliderEl=D.createElement('input');
    sliderEl.type='range';sliderEl.min='-30';sliderEl.max='50';sliderEl.value='0';
    sliderEl.style.cssText='width:200px;accent-color:#2563eb;';
    var sliderLabel=el('span',{style:{fontSize:'13px',fontWeight:'700',color:'#2563eb',minWidth:'50px',display:'inline-block'}},['0%']);

    sliderEl.addEventListener('input',function(){
      sliderVal=parseInt(this.value);
      sliderLabel.textContent=(sliderVal>0?'+':'')+sliderVal+'%';
    });

    var applyBtn=el('button',{cls:'hbtn hbtn-primary',style:{fontSize:'12px'}},['Apply Growth']);
    applyBtn.addEventListener('click',function(){
      var mult=1+sliderVal/100;
      rev.budget=rev.budget.map(function(v){return Math.round((v||0)*mult);});
      saveBudget();
      rebuildTable();
    });

    var loadActualsBtn=el('button',{cls:'hbtn',style:{fontSize:'12px'}},['↓ Load Last Year Actuals']);
    loadActualsBtn.addEventListener('click',function(){
      loadActualsBtn.textContent='Loading…';loadActualsBtn.disabled=true;
      // Load previous FY
      var prevFY=(BD.fy||BUDGET_FY_START)-1;
      api('/budget-sales?fy='+prevFY).then(function(d){
        if(d.months){d.months.forEach(function(m,i){rev.lastYear[i]=m.total||0;});}
        saveBudget();rebuildTable();
        loadActualsBtn.textContent='↓ Load Last Year Actuals';loadActualsBtn.disabled=false;
        toast('Last year actuals loaded','ok');
      }).catch(function(){loadActualsBtn.textContent='↓ Load Last Year Actuals';loadActualsBtn.disabled=false;toast('Load failed','err');});
    });

    var tableWrap=D.createElement('div');

    function rebuildTable(){
      tableWrap.innerHTML='';
      var totalBudget=sum(rev.budget);
      var totalLY=sum(rev.lastYear);

      var thead=D.createElement('thead');
      var hr=D.createElement('tr');
      ['Month','Last Year (Actual)','Budget (editable)','COS @ '+BD.cos_rate+'%','Gross Profit','Margin %'].forEach(function(h){
        var t=D.createElement('th');t.textContent=h;hr.appendChild(t);
      });
      thead.appendChild(hr);

      var tbody=D.createElement('tbody');
      BUDGET_MONTHS.forEach(function(m,i){
        var budget=rev.budget[i]||0;
        var ly=rev.lastYear[i]||0;
        var cos=Math.round(budget*cosRate);
        var gp=budget-cos;
        var margin=budget>0?Math.round(gp/budget*100):0;
        var marginColor=margin<38?'#dc2626':margin<44?'#f59e0b':'#16a34a';
        var isCurrent=i===curFYIdx;

        var row=D.createElement('tr');
        if(isCurrent)row.style.background='#f0f9ff';

        var mTd=D.createElement('td');mTd.style.fontWeight=isCurrent?'700':'400';
        mTd.textContent=m+(isCurrent?' ←':'');row.appendChild(mTd);

        var lyTd=D.createElement('td');lyTd.textContent=fmtN(ly);lyTd.style.color='#6b7280';row.appendChild(lyTd);

        var budTd=D.createElement('td');
        var inp=numInp(budget,function(v){rev.budget[i]=v;rebuildTable();},90);
        budTd.appendChild(inp);row.appendChild(budTd);

        var cosTd=D.createElement('td');cosTd.textContent=fmtN(cos);cosTd.style.color='#dc2626';row.appendChild(cosTd);
        var gpTd=D.createElement('td');gpTd.textContent=fmtN(gp);gpTd.style.fontWeight='600';row.appendChild(gpTd);
        var mrgTd=D.createElement('td');mrgTd.textContent=margin+'%';mrgTd.style.cssText='font-weight:700;color:'+marginColor+';';row.appendChild(mrgTd);
        tbody.appendChild(row);
      });

      var tfoot=D.createElement('tfoot');
      var fr=D.createElement('tr');fr.style.cssText='font-weight:700;background:#f9fafb;';
      var totalCOS=Math.round(totalBudget*cosRate);
      var totalGP=totalBudget-totalCOS;
      var totalMargin=totalBudget>0?Math.round(totalGP/totalBudget*100):0;
      var mColor=totalMargin<38?'#dc2626':totalMargin<44?'#f59e0b':'#16a34a';
      [['TOTAL',''],['',fmtN(totalLY)],[fmtN(totalBudget)],[fmtN(totalCOS)],[fmtN(totalGP)],[totalMargin+'%']].forEach(function(pair,ci){
        var t=D.createElement('td');t.textContent=pair[0]!==undefined?pair[0]:pair;
        if(ci===0){t.textContent='TOTAL';t.appendChild(D.createElement('span'));}
        if(ci===1)t.textContent=fmtN(totalLY);
        if(ci===2)t.textContent=fmtN(totalBudget);
        if(ci===3){t.textContent=fmtN(totalCOS);t.style.color='#dc2626';}
        if(ci===4)t.textContent=fmtN(totalGP);
        if(ci===5){t.textContent=totalMargin+'%';t.style.color=mColor;}
        fr.appendChild(t);
      });
      tfoot.appendChild(fr);

      var tbl=D.createElement('table');tbl.className='htbl';
      tbl.appendChild(thead);tbl.appendChild(tbody);tbl.appendChild(tfoot);
      tableWrap.appendChild(tbl);

      // COS rate editor
      var cosDiv=D.createElement('div');
      cosDiv.style.cssText='margin-top:10px;font-size:12px;color:#6b7280;display:flex;align-items:center;gap:8px;';
      cosDiv.appendChild(D.createTextNode('COS rate: '));
      var cosInp=D.createElement('input');cosInp.type='number';cosInp.min='0';cosInp.max='100';cosInp.value=BD.cos_rate||46;
      cosInp.style.cssText='width:55px;border:1px solid #e2e8f0;border-radius:5px;padding:3px 6px;font-size:12px;';
      cosInp.addEventListener('keydown',function(e){e.stopPropagation();});
      cosInp.addEventListener('change',function(){BD.cos_rate=parseFloat(this.value)||46;saveBudget();rebuildTable();});
      cosDiv.appendChild(cosInp);
      cosDiv.appendChild(D.createTextNode('% — edit to match your actual cost of sales ratio'));
      tableWrap.appendChild(cosDiv);
    }
    rebuildTable();

    return el('div',{},[
      el('div',{style:{display:'flex',gap:'10px',alignItems:'center',flexWrap:'wrap',padding:'10px',background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0',marginBottom:'14px'}},[
        el('span',{style:{fontSize:'12px',fontWeight:'600',color:'#374151'}},['Growth slider: ']),
        sliderEl, sliderLabel, applyBtn, loadActualsBtn,
      ]),
      el('div',{cls:'htable-wrap'},[tableWrap]),
    ]);
  }

  // ── TAB 2: Expenses ──────────────────────────────────────────
  function buildExpenses(){
    var totalRevBudget=sum(BD.revenue.budget);
    var advCap=Math.round(totalRevBudget*0.05);

    var wrap=D.createElement('div');

    function rebuild(){
      wrap.innerHTML='';

      var addRow=el('div',{style:{display:'flex',gap:'8px',alignItems:'center',marginBottom:'10px',flexWrap:'wrap'}},[]);
      var nameInp=D.createElement('input');nameInp.className='hinp';nameInp.placeholder='Expense name…';
      nameInp.style.cssText='flex:1;min-width:140px;font-size:12px;';
      nameInp.addEventListener('keydown',function(e){e.stopPropagation();});
      var addBtn=el('button',{cls:'hbtn',style:{fontSize:'12px'}},['+ Add Expense']);
      addBtn.addEventListener('click',function(){
        var nm=nameInp.value.trim();if(!nm)return;
        BD.expenses.push({name:nm,budget:new Array(12).fill(0),lastYear:new Array(12).fill(0)});
        nameInp.value='';saveBudget();rebuild();
      });
      addRow.appendChild(nameInp);addRow.appendChild(addBtn);
      wrap.appendChild(addRow);

      var thead=D.createElement('thead');var hr=D.createElement('tr');
      ['Expense','Last Year Total','Annual Budget','Monthly Avg','vs Last Year','% of Revenue'].forEach(function(h){var t=D.createElement('th');t.textContent=h;hr.appendChild(t);});
      thead.appendChild(hr);

      var tbody=D.createElement('tbody');
      var grandLY=0,grandBudget=0;

      BD.expenses.forEach(function(exp,ei){
        var lyTotal=sum(exp.lastYear);
        var budTotal=sum(exp.budget);
        var diff=budTotal-lyTotal;
        var diffColor=diff>0?'#dc2626':'#16a34a';
        var revPct=totalRevBudget>0?Math.round(budTotal/totalRevBudget*100):0;
        var avgMo=Math.round(budTotal/12);
        grandLY+=lyTotal;grandBudget+=budTotal;

        var row=D.createElement('tr');

        // Expense name (editable)
        var nameTd=D.createElement('td');
        var nameEl=D.createElement('input');nameEl.type='text';nameEl.value=exp.name;
        nameEl.style.cssText='border:none;background:transparent;font-weight:600;font-size:12px;width:130px;font-family:inherit;';
        nameEl.addEventListener('keydown',function(e){e.stopPropagation();});
        nameEl.addEventListener('change',function(){exp.name=this.value;saveBudget();});
        var delBtn=D.createElement('button');delBtn.textContent='✕';delBtn.style.cssText='border:none;background:none;color:#dc2626;cursor:pointer;font-size:11px;margin-left:4px;';
        delBtn.addEventListener('click',function(){BD.expenses.splice(ei,1);saveBudget();rebuild();});
        nameTd.appendChild(nameEl);nameTd.appendChild(delBtn);
        row.appendChild(nameTd);

        var lyTd=D.createElement('td');lyTd.textContent=fmtN(lyTotal);lyTd.style.color='#6b7280';row.appendChild(lyTd);

        // Budget — click to expand monthly inputs
        var budTd=D.createElement('td');
        var budSpan=D.createElement('span');budSpan.textContent=fmtN(budTotal);budSpan.style.cssText='font-weight:600;cursor:pointer;text-decoration:underline dotted;';
        budSpan.title='Click to edit monthly breakdown';
        var monthlyDiv=D.createElement('div');monthlyDiv.style.display='none';
        monthlyDiv.style.cssText='display:none;grid-template-columns:repeat(6,1fr);gap:4px;margin-top:6px;';
        BUDGET_MONTHS.forEach(function(m,mi){
          var mWrap=D.createElement('div');mWrap.style.cssText='display:flex;flex-direction:column;align-items:center;gap:2px;';
          var mLbl=D.createElement('span');mLbl.textContent=m;mLbl.style.cssText='font-size:9px;color:#9ca3af;';
          var mInp=numInp(exp.budget[mi],function(v){exp.budget[mi]=v;budSpan.textContent=fmtN(sum(exp.budget));saveBudget();},52);
          mWrap.appendChild(mLbl);mWrap.appendChild(mInp);monthlyDiv.appendChild(mWrap);
        });
        var expanded=false;
        budSpan.addEventListener('click',function(){expanded=!expanded;monthlyDiv.style.display=expanded?'grid':'none';});
        budTd.appendChild(budSpan);budTd.appendChild(monthlyDiv);row.appendChild(budTd);

        var avgTd=D.createElement('td');avgTd.textContent=fmtN(avgMo);row.appendChild(avgTd);

        var diffTd=D.createElement('td');diffTd.textContent=(diff>0?'+':'')+fmtN(diff);diffTd.style.color=diffColor;diffTd.style.fontWeight='600';row.appendChild(diffTd);
        var pctTd=D.createElement('td');pctTd.textContent=revPct+'%';row.appendChild(pctTd);

        tbody.appendChild(row);
      });

      var tfoot=D.createElement('tfoot');var fr=D.createElement('tr');fr.style.cssText='font-weight:700;background:#f9fafb;';
      var totalDiff=grandBudget-grandLY;
      [['TOTAL'],fmtN(grandLY),fmtN(grandBudget),'—',(totalDiff>0?'+':'')+fmtN(totalDiff),totalRevBudget>0?Math.round(grandBudget/totalRevBudget*100)+'%':'—'].forEach(function(v,ci){
        var t=D.createElement('td');t.textContent=ci===0?'TOTAL':v;
        if(ci===4)t.style.color=totalDiff>0?'#dc2626':'#16a34a';
        fr.appendChild(t);
      });
      tfoot.appendChild(fr);

      var tbl=D.createElement('table');tbl.className='htbl';
      tbl.appendChild(thead);tbl.appendChild(tbody);tbl.appendChild(tfoot);
      wrap.appendChild(el('div',{cls:'htable-wrap'},[tbl]));

      // Advertising note
      wrap.appendChild(el('div',{style:{marginTop:'10px',padding:'10px 14px',background:'#eff6ff',borderRadius:'8px',fontSize:'12px',color:'#1d4ed8',border:'1px solid #bfdbfe'}},
        ['💡 Recommended advertising cap: '+fmtN(advCap)+' (5% of budgeted revenue = '+fmtN(totalRevBudget)+')']));
    }
    rebuild();
    return wrap;
  }

  // ── TAB 3: Salaries ──────────────────────────────────────────
  function buildSalaries(){
    var gpRate=1-(BD.cos_rate||46)/100;
    var totalRevBudget=sum(BD.revenue.budget);

    var wrap=D.createElement('div');

    function rebuild(){
      wrap.innerHTML='';

      // Section 1: Owner Draw
      var odSection=el('div',{style:{marginBottom:'18px'}},[
        el('h4',{style:{fontWeight:'700',fontSize:'13px',marginBottom:'8px',borderBottom:'1.5px solid #e2e8f0',paddingBottom:'6px'}},['👤 Owner Draw']),
      ]);
      var odTotal=sum(BD.ownerDraw);
      var odTable=D.createElement('table');odTable.className='htbl';
      var odHead=D.createElement('thead');var ohr=D.createElement('tr');
      BUDGET_MONTHS.concat(['Annual Total']).forEach(function(m){var t=D.createElement('th');t.textContent=m;ohr.appendChild(t);});
      odHead.appendChild(ohr);odTable.appendChild(odHead);
      var odBody=D.createElement('tbody');var odr=D.createElement('tr');
      var runTotal=0;
      BUDGET_MONTHS.forEach(function(m,i){
        var td2=D.createElement('td');
        td2.appendChild(numInp(BD.ownerDraw[i],function(v){BD.ownerDraw[i]=v;rebuild();},68));
        odr.appendChild(td2);
      });
      var runTd=D.createElement('td');runTd.textContent=fmtN(odTotal);runTd.style.fontWeight='700';odr.appendChild(runTd);
      odBody.appendChild(odr);odTable.appendChild(odBody);
      odSection.appendChild(el('div',{cls:'htable-wrap'},[odTable]));
      wrap.appendChild(odSection);

      // Section 2: Staff Wages
      var swSection=el('div',{style:{marginBottom:'18px'}},[
        el('h4',{style:{fontWeight:'700',fontSize:'13px',marginBottom:'8px',borderBottom:'1.5px solid #e2e8f0',paddingBottom:'6px'}},['👥 Staff Wages']),
      ]);
      var swLY=sum(BD.staffWages.lastYear);var swBudget=sum(BD.staffWages.budget);
      var swDiff=swBudget-swLY;
      var swTable=D.createElement('table');swTable.className='htbl';
      var swHead=D.createElement('thead');var swhr=D.createElement('tr');
      ['','Jan LY','Feb LY','Mar LY'].concat(BUDGET_MONTHS.map(function(m){return m+' Budget';})).concat(['LY Total','Budget Total','Change']).forEach(function(h){
        var t=D.createElement('th');t.textContent=h;swhr.appendChild(t);
      });
      // Simplified: just show annual LY, monthly budget inputs, totals
      swHead.innerHTML='';var r2=D.createElement('tr');
      ['Wages (Last Year Total)','Wages (Budget)'].forEach(function(h){var t=D.createElement('th');t.textContent=h;r2.appendChild(t);});
      BUDGET_MONTHS.forEach(function(m){var t=D.createElement('th');t.textContent=m;r2.appendChild(t);});
      ['Total','vs LY'].forEach(function(h){var t=D.createElement('th');t.textContent=h;r2.appendChild(t);});
      swHead.appendChild(r2);swTable.appendChild(swHead);
      var swBody=D.createElement('tbody');
      // Last year row
      var lyRow=D.createElement('tr');var lyLbl=D.createElement('td');lyLbl.textContent='Last Year';lyLbl.style.fontWeight='600';lyRow.appendChild(lyLbl);
      var lyTtl=D.createElement('td');lyTtl.textContent=fmtN(swLY);lyTtl.style.color='#6b7280';lyRow.appendChild(lyTtl);
      BUDGET_MONTHS.forEach(function(m,i){var t=D.createElement('td');t.textContent=fmtN(BD.staffWages.lastYear[i]||0);t.style.color='#9ca3af';t.style.fontSize='11px';lyRow.appendChild(t);});
      var lyT=D.createElement('td');lyT.textContent=fmtN(swLY);lyRow.appendChild(lyT);
      var lyC=D.createElement('td');lyC.textContent='—';lyRow.appendChild(lyC);
      swBody.appendChild(lyRow);
      // Budget row
      var budRow=D.createElement('tr');var budLbl=D.createElement('td');budLbl.textContent='Budget';budLbl.style.fontWeight='600';budRow.appendChild(budLbl);
      var budLYRef=D.createElement('td');budLYRef.textContent=fmtN(swLY);budLYRef.style.color='#6b7280';budRow.appendChild(budLYRef);
      BUDGET_MONTHS.forEach(function(m,i){
        var td3=D.createElement('td');
        td3.appendChild(numInp(BD.staffWages.budget[i],function(v){BD.staffWages.budget[i]=v;rebuild();},68));
        budRow.appendChild(td3);
      });
      var budTtl=D.createElement('td');budTtl.textContent=fmtN(swBudget);budTtl.style.fontWeight='700';budRow.appendChild(budTtl);
      var chgTd=D.createElement('td');chgTd.textContent=(swDiff>0?'+':'')+fmtN(swDiff);chgTd.style.cssText='font-weight:700;color:'+(swDiff>0?'#dc2626':'#16a34a')+';';budRow.appendChild(chgTd);
      swBody.appendChild(budRow);
      swTable.appendChild(swBody);
      swSection.appendChild(el('div',{cls:'htable-wrap'},[swTable]));
      wrap.appendChild(swSection);

      // Section 3: New Hire
      var nhSection=el('div',{style:{marginBottom:'18px'}},[
        el('h4',{style:{fontWeight:'700',fontSize:'13px',marginBottom:'8px',borderBottom:'1.5px solid #e2e8f0',paddingBottom:'6px'}},['New Hire (Marketing / Other)']),
      ]);
      var nh=BD.newHire;
      var nhControls=el('div',{style:{display:'flex',gap:'12px',flexWrap:'wrap',alignItems:'center',marginBottom:'10px',fontSize:'12px'}},[]);
      var titleInp=D.createElement('input');titleInp.className='hinp';titleInp.value=nh.title||'';titleInp.placeholder='Position title…';
      titleInp.style.cssText='width:160px;font-size:12px;';
      titleInp.addEventListener('keydown',function(e){e.stopPropagation();});
      titleInp.addEventListener('change',function(){nh.title=this.value;saveBudget();});
      nhControls.appendChild(el('label',{style:{fontSize:'12px',color:'#6b7280'}},['Position: ']));
      nhControls.appendChild(titleInp);

      var salInp=D.createElement('input');salInp.type='number';salInp.min='0';salInp.value=nh.salary||0;
      salInp.style.cssText='width:90px;border:1px solid #e2e8f0;border-radius:6px;padding:4px 6px;font-size:12px;';
      salInp.addEventListener('keydown',function(e){e.stopPropagation();});
      salInp.addEventListener('change',function(){nh.salary=parseFloat(this.value)||0;saveBudget();rebuild();});
      nhControls.appendChild(el('label',{style:{fontSize:'12px',color:'#6b7280'}},['Salary/month: N$ ']));
      nhControls.appendChild(salInp);

      var startSel=D.createElement('select');startSel.className='hsel';startSel.style.cssText='font-size:12px;';
      BUDGET_MONTHS.forEach(function(m,i){var o=D.createElement('option');o.value=i;o.textContent=m;if(i===nh.startMonth)o.selected=true;startSel.appendChild(o);});
      startSel.addEventListener('change',function(){nh.startMonth=parseInt(this.value);saveBudget();rebuild();});
      nhControls.appendChild(el('label',{style:{fontSize:'12px',color:'#6b7280'}},['Starts: ']));
      nhControls.appendChild(startSel);
      nhSection.appendChild(nhControls);

      if(nh.salary>0){
        var nhTable=D.createElement('table');nhTable.className='htbl';
        var nhHead=D.createElement('thead');var nhr=D.createElement('tr');
        ['Month','Salary Cost','Break-even Revenue Needed','Budget Revenue','Surplus vs Break-even'].forEach(function(h){var t=D.createElement('th');t.textContent=h;nhr.appendChild(t);});
        nhHead.appendChild(nhr);nhTable.appendChild(nhHead);
        var nhBody=D.createElement('tbody');
        var nhAnnual=0;
        BUDGET_MONTHS.forEach(function(m,i){
          if(i<nh.startMonth)return;
          nhAnnual+=nh.salary;
          var breakEven=gpRate>0?Math.round(nh.salary/gpRate):0;
          var budRev=BD.revenue.budget[i]||0;
          var surplus=budRev-breakEven;
          var row=D.createElement('tr');
          [m,fmtN(nh.salary),fmtN(breakEven),fmtN(budRev),(surplus>0?'+':'')+fmtN(surplus)].forEach(function(v,vi){
            var t=D.createElement('td');t.textContent=v;
            if(vi===4)t.style.cssText='font-weight:700;color:'+(surplus>0?'#16a34a':'#dc2626')+';';
            row.appendChild(t);
          });
          nhBody.appendChild(row);
        });
        nhTable.appendChild(nhBody);
        var nhFoot=D.createElement('tfoot');var nhFr=D.createElement('tr');nhFr.style.cssText='font-weight:700;background:#f9fafb;';
        ['Annual Cost',fmtN(nhAnnual),'','',''].forEach(function(v,vi){var t=D.createElement('td');t.textContent=vi===0?'Annual Cost':v;nhFr.appendChild(t);});
        nhFoot.appendChild(nhFr);nhTable.appendChild(nhFoot);
        nhSection.appendChild(el('div',{cls:'htable-wrap'},[nhTable]));
      }
      wrap.appendChild(nhSection);

      // Summary at bottom
      var totalOD=sum(BD.ownerDraw);
      var totalSW=sum(BD.staffWages.budget);
      var nhMonths=Math.max(0,12-(BD.newHire.startMonth||0));
      var totalNH=(BD.newHire.salary||0)*nhMonths;
      var totalSalaries=totalOD+totalSW+totalNH;
      var lyTotalSal=sum(BD.staffWages.lastYear);
      var salChange=totalSalaries-lyTotalSal;
      var salRevPct=totalRevBudget>0?Math.round(totalSalaries/totalRevBudget*100):0;
      wrap.appendChild(el('div',{style:{background:'#f9fafb',borderRadius:'10px',padding:'14px',border:'1px solid #e2e8f0',display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:'10px'}},[
        el('div',{},[el('div',{style:{fontSize:'11px',color:'#6b7280'}},['Owner Draw']),el('div',{style:{fontWeight:'700',fontSize:'14px'}},[fmtN(totalOD)])]),
        el('div',{},[el('div',{style:{fontSize:'11px',color:'#6b7280'}},['Staff Wages']),el('div',{style:{fontWeight:'700',fontSize:'14px'}},[fmtN(totalSW)])]),
        el('div',{},[el('div',{style:{fontSize:'11px',color:'#6b7280'}},['New Hire']),el('div',{style:{fontWeight:'700',fontSize:'14px'}},[fmtN(totalNH)])]),
        el('div',{},[el('div',{style:{fontSize:'11px',color:'#6b7280'}},['Total Salary Bill']),el('div',{style:{fontWeight:'700',fontSize:'16px',color:'#1a1a2e'}},[fmtN(totalSalaries)])]),
        el('div',{},[el('div',{style:{fontSize:'11px',color:'#6b7280'}},['vs Last Year']),el('div',{style:{fontWeight:'700',color:salChange>0?'#dc2626':'#16a34a'}},[( salChange>0?'+':'')+fmtN(salChange)])]),
        el('div',{},[el('div',{style:{fontSize:'11px',color:'#6b7280'}},['% of Revenue']),el('div',{style:{fontWeight:'700'}},[salRevPct+'%'])]),
      ]));
    }
    rebuild();
    return wrap;
  }

  // ── TAB 4: Summary ───────────────────────────────────────────
  function buildSummary(){
    var cosRate=(BD.cos_rate||46)/100;
    var totalRevBudget=sum(BD.revenue.budget);
    var totalCOS=Math.round(totalRevBudget*cosRate);
    var totalGP=totalRevBudget-totalCOS;
    var totalExpenses=BD.expenses.reduce(function(s,e){return s+sum(e.budget);},0);
    var totalOD=sum(BD.ownerDraw);
    var totalSW=sum(BD.staffWages.budget);
    var nhMonths=Math.max(0,12-(BD.newHire.startMonth||0));
    var totalNH=(BD.newHire.salary||0)*nhMonths;
    var totalSalaries=totalOD+totalSW+totalNH;
    var totalAllExp=totalExpenses+totalSalaries;
    var netProfit=totalGP-totalAllExp;
    var netMargin=totalRevBudget>0?Math.round(netProfit/totalRevBudget*100):0;
    var ownerReturn=totalOD+Math.max(0,netProfit);

    var npColor=netProfit>0&&netMargin>10?'#16a34a':netProfit>0?'#f59e0b':'#dc2626';
    var npBg=netProfit>0&&netMargin>10?'#f0fdf4':netProfit>0?'#fffbeb':'#fff5f5';

    // KPI cards
    var kpis=el('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:'12px',marginBottom:'16px'}},[
      el('div',{style:{background:'#f0f9ff',borderRadius:'12px',padding:'16px',border:'1px solid #bfdbfe'}},[
        el('div',{style:{fontSize:'11px',color:'#2563eb',fontWeight:'700',marginBottom:'4px'}},['PROJECTED REVENUE']),
        el('div',{style:{fontSize:'20px',fontWeight:'800',color:'#1a1a2e'}},[fmtN(totalRevBudget)]),
      ]),
      el('div',{style:{background:'#f0fdf4',borderRadius:'12px',padding:'16px',border:'1px solid #86efac'}},[
        el('div',{style:{fontSize:'11px',color:'#16a34a',fontWeight:'700',marginBottom:'4px'}},['GROSS PROFIT']),
        el('div',{style:{fontSize:'20px',fontWeight:'800',color:'#1a1a2e'}},[fmtN(totalGP)]),
        el('div',{style:{fontSize:'11px',color:'#6b7280'}},['at '+(100-Math.round(cosRate*100))+'% margin']),
      ]),
      el('div',{style:{background:'#fff5f5',borderRadius:'12px',padding:'16px',border:'1px solid #fca5a5'}},[
        el('div',{style:{fontSize:'11px',color:'#dc2626',fontWeight:'700',marginBottom:'4px'}},['TOTAL EXPENSES']),
        el('div',{style:{fontSize:'20px',fontWeight:'800',color:'#1a1a2e'}},[fmtN(totalAllExp)]),
        el('div',{style:{fontSize:'11px',color:'#6b7280'}},['incl. salaries & owner draw']),
      ]),
      el('div',{style:{background:npBg,borderRadius:'12px',padding:'16px',border:'1px solid #e2e8f0'}},[
        el('div',{style:{fontSize:'11px',color:npColor,fontWeight:'700',marginBottom:'4px'}},['NET PROFIT']),
        el('div',{style:{fontSize:'20px',fontWeight:'800',color:npColor}},[fmtN(netProfit)]),
        el('div',{style:{fontSize:'11px',color:'#6b7280'}},[netMargin+'% net margin']),
      ]),
    ]);

    var ownerNote=el('div',{style:{background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:'10px',padding:'12px 16px',marginBottom:'16px',fontSize:'13px',color:'#1d4ed8'}},[
      '👤 Total Owner Return: ',el('strong',{},[fmtN(ownerReturn)]),' (Draw: '+fmtN(totalOD)+(netProfit>0?' + Net Profit: '+fmtN(netProfit):' | Net Profit: '+fmtN(netProfit))+')',
    ]);

    // Month-by-month projection table
    var projTable=D.createElement('table');projTable.className='htbl';
    var projHead=D.createElement('thead');var pr=D.createElement('tr');
    ['Month','Revenue','Gross Profit','Expenses','Net Profit','Margin %',''].forEach(function(h){var t=D.createElement('th');t.textContent=h;pr.appendChild(t);});
    projHead.appendChild(pr);projTable.appendChild(projHead);
    var projBody=D.createElement('tbody');
    BUDGET_MONTHS.forEach(function(m,i){
      var rev=BD.revenue.budget[i]||0;
      var cos=Math.round(rev*cosRate);
      var gp=rev-cos;
      var monthExp=BD.expenses.reduce(function(s,e){return s+( e.budget[i]||0);},0);
      var monthOD=BD.ownerDraw[i]||0;
      var monthSW=BD.staffWages.budget[i]||0;
      var monthNH=i>=(BD.newHire.startMonth||0)?(BD.newHire.salary||0):0;
      var monthTotalExp=monthExp+monthOD+monthSW+monthNH;
      var np=gp-monthTotalExp;
      var mg=rev>0?Math.round(np/rev*100):0;
      var npC=np>0?'#16a34a':'#dc2626';
      var hasNH=i>=(BD.newHire.startMonth||0)&&(BD.newHire.salary||0)>0;
      var isCur=i===curFYIdx;
      var row=D.createElement('tr');if(isCur)row.style.background='#f0f9ff';
      [m+(hasNH?' NEW':'')+(isCur?' ←':''),fmtN(rev),fmtN(gp),fmtN(monthTotalExp),fmtN(np),mg+'%'].forEach(function(v,vi){
        var t=D.createElement('td');t.textContent=v;
        if(vi===4){t.style.color=npC;t.style.fontWeight='700';}
        if(vi===5){t.style.color=mg>0?'#16a34a':'#dc2626';}
        row.appendChild(t);
      });
      // Actual vs budget indicator
      var actTd=D.createElement('td');
      if(actuals[i]>0&&rev>0){
        var actPct=Math.round(actuals[i]/rev*100);
        var actColor=actPct>=90?'#16a34a':actPct>=70?'#f59e0b':'#dc2626';
        actTd.innerHTML='<span style="font-size:10px;font-weight:700;color:'+actColor+'">Actual: '+actPct+'%</span>';
      }
      row.appendChild(actTd);
      projBody.appendChild(row);
    });
    projTable.appendChild(projBody);
    // Totals footer
    var pf=D.createElement('tfoot');var pfr=D.createElement('tr');pfr.style.cssText='font-weight:700;background:#f9fafb;';
    var npC2=netProfit>0?'#16a34a':'#dc2626';
    [['TOTAL'],fmtN(totalRevBudget),fmtN(totalGP),fmtN(totalAllExp),fmtN(netProfit),netMargin+'%',''].forEach(function(v,vi){
      var t=D.createElement('td');t.textContent=vi===0?'TOTAL':v;
      if(vi===4){t.style.color=npC2;t.style.fontWeight='800';}
      pfr.appendChild(t);
    });
    pf.appendChild(pfr);projTable.appendChild(pf);

    // Simple bar chart: Budget vs Actual for completed months
    var chartData=BUDGET_MONTHS.map(function(m,i){
      return{label:m,budget:BD.revenue.budget[i]||0,actual:actuals[i]||0};
    }).filter(function(d){return d.budget>0||d.actual>0;});
    var maxVal=Math.max.apply(null,chartData.map(function(d){return Math.max(d.budget,d.actual);}));
    var chartEl=el('div',{style:{display:'flex',alignItems:'flex-end',gap:'6px',height:'100px',padding:'8px 0'}},[]);
    chartData.forEach(function(d){
      var grp=el('div',{style:{display:'flex',flexDirection:'column',alignItems:'center',gap:'2px',flex:'1',minWidth:'0'}},[]);
      var bars=el('div',{style:{display:'flex',gap:'2px',alignItems:'flex-end',width:'100%',height:'80px'}},[]);
      var bh=maxVal>0?Math.max(2,Math.round(d.budget/maxVal*76)):0;
      var ah=maxVal>0?Math.max(2,Math.round(d.actual/maxVal*76)):0;
      var bb=el('div',{style:{flex:'1',height:bh+'px',background:'#bfdbfe',borderRadius:'3px 3px 0 0',minHeight:'2px'}},[]); bb.title='Budget: '+fmtN(d.budget);
      var ab=el('div',{style:{flex:'1',height:ah+'px',background:d.actual>=d.budget*0.9?'#4ade80':d.actual>0?'#fb923c':'transparent',borderRadius:'3px 3px 0 0',minHeight:d.actual>0?'2px':'0'}},[]); ab.title='Actual: '+fmtN(d.actual);
      bars.appendChild(bb);bars.appendChild(ab);
      grp.appendChild(bars);
      grp.appendChild(el('div',{style:{fontSize:'9px',color:'#9ca3af',textAlign:'center'}},[d.label]));
      chartEl.appendChild(grp);
    });

    // Export PDF button
    var exportBtn=el('button',{cls:'hbtn hbtn-primary',style:{marginTop:'12px'},onClick:function(){printBudgetSummary(totalRevBudget,totalGP,totalAllExp,netProfit,netMargin,ownerReturn);}},['🖨 Export / Print Summary']);

    // PIN change
    var changePinSection=el('div',{style:{marginTop:'20px',padding:'14px',background:'#f8fafc',borderRadius:'10px',border:'1px solid #e2e8f0'}},[
      el('h4',{style:{fontWeight:'700',fontSize:'13px',marginBottom:'10px'}},['🔑 Change Budget PIN']),
    ]);
    var newPin1=D.createElement('input');newPin1.type='password';newPin1.placeholder='New PIN (4-6 digits)';newPin1.maxLength=6;newPin1.style.cssText='width:140px;border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px;font-size:13px;margin-right:8px;font-family:inherit;';
    newPin1.addEventListener('keydown',function(e){e.stopPropagation();});
    var newPin2=D.createElement('input');newPin2.type='password';newPin2.placeholder='Confirm PIN';newPin2.maxLength=6;newPin2.style.cssText='width:140px;border:1px solid #e2e8f0;border-radius:6px;padding:6px 10px;font-size:13px;margin-right:8px;font-family:inherit;';
    newPin2.addEventListener('keydown',function(e){e.stopPropagation();});
    var pinSaveBtn=el('button',{cls:'hbtn hbtn-primary',style:{fontSize:'12px'},onClick:function(){
      if(newPin1.value.length<4){toast('PIN must be 4-6 digits','err');return;}
      if(newPin1.value!==newPin2.value){toast('PINs do not match','err');return;}
      api('/settings',{method:'POST',body:JSON.stringify({budget_pin:newPin1.value})}).then(function(r){
        if(r.success){CFG.budget_pin=newPin1.value;toast('Budget PIN updated','ok');newPin1.value='';newPin2.value='';}
        else{toast('Save failed','err');}
      }).catch(function(e){toast('Error: '+e.message,'err');});
    }},['Save New PIN']);
    changePinSection.appendChild(newPin1);
    changePinSection.appendChild(newPin2);
    changePinSection.appendChild(pinSaveBtn);

    return el('div',{},[kpis,ownerNote,
      el('div',{cls:'hrep-card'},[
        el('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px'}},[
          el('h3',{cls:'hrep-title',style:{marginBottom:'0'}},['📅 Month-by-Month Projection — FY '+BD.fy+'/'+(BD.fy+1)]),
          el('div',{style:{fontSize:'11px',color:'#9ca3af',display:'flex',gap:'12px'}},[
            el('span',{style:{display:'flex',alignItems:'center',gap:'4px'}},[el('div',{style:{width:'12px',height:'12px',background:'#bfdbfe',borderRadius:'2px'}},[]),' Budget']),
            el('span',{style:{display:'flex',alignItems:'center',gap:'4px'}},[el('div',{style:{width:'12px',height:'12px',background:'#4ade80',borderRadius:'2px'}},[]),' Actual (on track)']),
          ]),
        ]),
        el('div',{style:{marginBottom:'10px'}},[chartEl]),
        el('div',{cls:'htable-wrap'},[projTable]),
        exportBtn,
      ]),
      changePinSection,
    ]);
  }

  function printBudgetSummary(rev,gp,exp,np,npm,or2){
    var w=window.open('','_blank','width=750,height=900');
    if(!w){toast('Allow popups to print','err');return;}
    var cosRate=(BD.cos_rate||46);
    w.document.write('<!DOCTYPE html><html><head><title>Budget Summary — FY '+BD.fy+'/'+(BD.fy+1)+'</title><style>body{font-family:Arial,sans-serif;padding:30px;font-size:12px;color:#111;}h1{font-size:18px;margin-bottom:4px;}table{width:100%;border-collapse:collapse;margin:12px 0;}th,td{border:1px solid #ddd;padding:6px 10px;text-align:left;}th{background:#f5f5f5;font-weight:700;}tr:nth-child(even){background:#fafafa;}.kpi{display:inline-block;padding:10px 16px;margin:4px;border-radius:8px;border:1px solid #ddd;min-width:150px;}.kpi-label{font-size:10px;color:#888;font-weight:700;text-transform:uppercase;}.kpi-val{font-size:18px;font-weight:800;}@media print{button{display:none}}</style></head><body>');
    w.document.write('<h1>Budget & Sales Tracker — FY '+BD.fy+'/'+(BD.fy+1)+'</h1>');
    w.document.write('<p style="color:#888;font-size:11px">All figures ex-VAT &nbsp;|&nbsp; Currency: N$ &nbsp;|&nbsp; COS rate: '+cosRate+'%</p>');
    w.document.write('<div style="margin:16px 0">');
    [['Projected Revenue','N$ '+rev.toLocaleString()],['Gross Profit','N$ '+gp.toLocaleString()],['Total Expenses','N$ '+exp.toLocaleString()],['Net Profit','N$ '+np.toLocaleString()+' ('+npm+'%)'],['Owner Return','N$ '+or2.toLocaleString()]].forEach(function(k){
      w.document.write('<div class="kpi"><div class="kpi-label">'+k[0]+'</div><div class="kpi-val">'+k[1]+'</div></div>');
    });
    w.document.write('</div>');
    w.document.write('<h3>Month-by-Month Projection</h3><table><tr><th>Month</th><th>Revenue Budget</th><th>Gross Profit</th><th>Expenses</th><th>Net Profit</th><th>Margin</th><th>Actual Sales</th></tr>');
    var cosRateD=cosRate/100;
    BUDGET_MONTHS.forEach(function(m,i){
      var rv=BD.revenue.budget[i]||0;var cos2=Math.round(rv*cosRateD);var gp2=rv-cos2;
      var mExp=BD.expenses.reduce(function(s,e){return s+(e.budget[i]||0);},0)+(BD.ownerDraw[i]||0)+(BD.staffWages.budget[i]||0)+(i>=(BD.newHire.startMonth||0)?(BD.newHire.salary||0):0);
      var np2=gp2-mExp;var mg=rv>0?Math.round(np2/rv*100):0;
      w.document.write('<tr><td>'+m+'</td><td>N$ '+rv.toLocaleString()+'</td><td>N$ '+gp2.toLocaleString()+'</td><td>N$ '+mExp.toLocaleString()+'</td><td style="color:'+(np2>0?'green':'red')+'">N$ '+np2.toLocaleString()+'</td><td>'+mg+'%</td><td>N$ '+(actuals[i]||0).toLocaleString()+'</td></tr>');
    });
    w.document.write('</table>');
    w.document.write('<br><button onclick="window.print()">🖨 Print</button></body></html>');
    w.document.close();
  }

  // ── Load budget data ─────────────────────────────────────────
  function loadBudgetData(){
    if(S.budgetLoaded)return;
    api('/budget').then(function(d){
      S.budget=d&&d.revenue?d:null;
      S.budgetLoaded=true;
      // Load current FY sales data
      if(!S.budgetSalesLoaded){
        api('/budget-sales?fy='+(d&&d.fy?d.fy:BUDGET_FY_START)).then(function(sd){
          S.budgetSalesData=sd;S.budgetSalesLoaded=true;
          if(S.page==='budget')redraw();
        }).catch(function(){S.budgetSalesLoaded=true;if(S.page==='budget')redraw();});
      }
      if(S.page==='budget')redraw();
    }).catch(function(){S.budgetLoaded=true;if(S.page==='budget')redraw();});
  }

  // ── FY selector ──────────────────────────────────────────────
  var fyEl=D.createElement('select');fyEl.className='hsel';fyEl.style.cssText='font-size:12px;';
  var curFY=BD.fy||BUDGET_FY_START;
  for(var fy=curFY-2;fy<=curFY+2;fy++){
    var opt=D.createElement('option');opt.value=fy;opt.textContent='FY '+fy+'/'+(fy+1)+' (Mar '+fy+' – Feb '+(fy+1)+')';if(fy===curFY)opt.selected=true;
    fyEl.appendChild(opt);
  }
  fyEl.addEventListener('change',function(){BD.fy=parseInt(this.value);S.budgetSalesLoaded=false;S.budgetSalesData=null;saveBudget();loadBudgetData();redraw();});

  var lockBtn=el('button',{cls:'hbtn',style:{fontSize:'12px',color:'#dc2626',borderColor:'#dc2626'},onClick:function(){S.budgetAuth=false;redraw();}},['🔒 Lock']);

  // ── Tab content ──────────────────────────────────────────────
  var tabContent=D.createElement('div');
  var progressBar=buildProgressBar();

  function renderTab(){
    tabContent.innerHTML='';
    if(progressBar)tabContent.appendChild(progressBar);
    var content=S.budgetTab==='revenue'?buildRevenue():
                S.budgetTab==='expenses'?buildExpenses():
                S.budgetTab==='salaries'?buildSalaries():
                buildSummary();
    tabContent.appendChild(content);
  }
  renderTab();

  return el('div',{cls:'hpage',style:{overflow:'hidden',display:'flex',flexDirection:'column'}},[
    el('div',{cls:'hpage-head'},[
      el('h2',{cls:'hpage-title'},['💼 Budget & Sales Tracker']),
      el('div',{style:{display:'flex',gap:'8px',alignItems:'center'}},[fyEl,lockBtn]),
    ]),
    el('div',{cls:'htabs',style:{padding:'0 20px',borderBottom:'1.5px solid var(--bd)',flexShrink:'0'}},[
      el('button',{cls:'htab'+(S.budgetTab==='revenue'?' active':''),onClick:function(){S.budgetTab='revenue';renderTab();}},['📈 Revenue & GP']),
      el('button',{cls:'htab'+(S.budgetTab==='expenses'?' active':''),onClick:function(){S.budgetTab='expenses';renderTab();}},['💸 Expenses']),
      el('button',{cls:'htab'+(S.budgetTab==='salaries'?' active':''),onClick:function(){S.budgetTab='salaries';renderTab();}},['👥 Salaries']),
      el('button',{cls:'htab'+(S.budgetTab==='summary'?' active':''),onClick:function(){S.budgetTab='summary';renderTab();}},['Summary']),
    ]),
    el('div',{style:{flex:'1',overflowY:'auto',padding:'16px 20px'}},[tabContent]),
  ]);
}

function settingsPage(){
  var vals=Object.assign({},CFG);
  return el('div',{cls:'hpage'},[
    el('div',{cls:'hpage-head'},[el('h2',{cls:'hpage-title'},['Settings'])]),
    el('div',{cls:'hpage-body'},[
      el('div',{cls:'hrep-card',style:{maxWidth:'600px',marginBottom:'18px'}},[
        el('h3',{cls:'hrep-title'},['Notifications & Sound']),
        el('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'14px',padding:'12px 0'}},[
          el('div',{},[
            el('strong',{style:{display:'block',fontSize:'13px',color:'#243B53'}},['Payment confirmation sound']),
            el('span',{style:{display:'block',fontSize:'12px',color:'#6B7C93',marginTop:'3px'}},['Play a short, soft beep when a POS sale is completed.']),
          ]),
          (function(){
            var cb=el('input',{type:'checkbox',checked:S.soundEnabled,style:{width:'42px',height:'22px',accentColor:'#4FB8D3'}});
            cb.addEventListener('change',function(){S.soundEnabled=cb.checked;try{localStorage.setItem('hpos_sound_enabled',S.soundEnabled?'1':'0');}catch(e){};toast('Sound notifications '+(S.soundEnabled?'enabled':'disabled'),'ok');});
            return cb;
          })(),
        ]),
        el('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'14px',borderTop:'1px solid #E6EEF2',paddingTop:'12px'}},[
          el('div',{},[
            el('strong',{style:{display:'block',fontSize:'13px',color:'#243B53'}},['Desktop order notifications']),
            el('span',{style:{display:'block',fontSize:'12px',color:'#6B7C93',marginTop:'3px'}},['Browser notifications appear when new website orders are detected.']),
          ]),
          el('button',{cls:'hbtn hbtn-sm',onClick:function(){if('Notification' in window)Notification.requestPermission().then(function(p){toast(p==='granted'?'Desktop notifications enabled':'Notifications not enabled',p==='granted'?'ok':'err');});else toast('This browser does not support desktop notifications','err');}},['Enable']),
        ]),
      ]),
      el('div',{cls:'hrep-card',style:{maxWidth:'600px'}},[
        el('h3',{cls:'hrep-title'},['Store & Receipt Details']),
        el('div',{cls:'hform'},[
          frow([sf('Store Name',vals,'store_name'),sf('Location',vals,'location')]),
          sf('Store Address',vals,'store_address'),
          frow([sf('Phone',vals,'store_phone'),sf('Email',vals,'store_email')]),
          frow([sf('VAT Number',vals,'vat_number'),sf('Currency Symbol',vals,'currency')]),
          frow([sf('Staff PIN (POS login — leave blank to disable)',vals,'staff_pin'),sf('Default Print Width',vals,'print_width_default'?'print_width_default':'print_width_default')]),
          el('div',{cls:'hfield'},[
            el('label',{cls:'hlbl'},['Default Print Width']),
            el('select',{cls:'hinp',onChange:function(e){S.printWidth=e.target.value;try{localStorage.setItem('hpos_printwidth',e.target.value);}catch(err){}}},[
              el('option',{value:'80mm',selected:S.printWidth==='80mm'},['80mm Receipt Printer']),
              el('option',{value:'58mm',selected:S.printWidth==='58mm'},['58mm Thermal Printer']),
              el('option',{value:'a4',  selected:S.printWidth==='a4'},  ['A4 Paper']),
            ]),
          ]),
          el('div',{cls:'hfield'},[
            el('label',{cls:'hlbl'},['Logo URL — paste URL to your store logo image']),
            (function(){
              var li=el('input',{cls:'hinp',type:'url',placeholder:'https://yoursite.com/logo.png',value:vals.logo_url||''});
              li.addEventListener('input',function(){vals.logo_url=li.value;});
              li.addEventListener('keydown',function(e){e.stopPropagation();});
              // preview
              var prev=el('div',{cls:'hlogo-prev'},[]);
              function updatePrev(){prev.innerHTML='';if(li.value){var img=el('img',{src:li.value,alt:'logo',style:{maxHeight:'50px',maxWidth:'160px',borderRadius:'4px',marginTop:'6px',border:'1px solid #eee'}});prev.appendChild(img);}}
              li.addEventListener('blur',updatePrev);
              if(vals.logo_url)setTimeout(updatePrev,50);
              return el('div',{},[li,prev]);
            })(),
          ]),
          el('div',{cls:'hfield'},[
            el('label',{cls:'hlbl'},['Receipt Footer Message']),
            (function(){var ta=el('textarea',{cls:'hinp',rows:'3'},[vals.receipt_footer||'']);ta.addEventListener('input',function(){vals.receipt_footer=ta.value;});ta.addEventListener('keydown',function(e){e.stopPropagation();});return ta;})(),
          ]),
          el('button',{cls:'hbtn hbtn-primary hbtn-full',style:{marginTop:'12px'},onClick:function(){
            api('/settings',{method:'POST',body:JSON.stringify(vals)}).then(function(){
              Object.assign(CFG,vals);
              toast('Settings saved!','ok');
            }).catch(function(e){toast(e.message,'err');});
          }},['💾 Save Settings']),
        ]),
        el('hr',{style:{margin:'18px 0',borderColor:'#eee'}},[]),
        el('h3',{cls:'hrep-title'},['Quick Links']),
        el('div',{cls:'hform'},[
          el('a',{cls:'hbtn',href:SITE_URL+'/wp-admin/edit.php?post_type=product',target:'_blank',style:{display:'block',marginBottom:'6px'}},['📦 Products']),
          el('a',{cls:'hbtn',href:SITE_URL+'/wp-admin/users.php',target:'_blank',style:{display:'block',marginBottom:'6px'}},['👥 Customers']),
          el('a',{cls:'hbtn',href:SITE_URL+'/wp-admin/admin.php?page=wc-settings&tab=shipping',target:'_blank',style:{display:'block',marginBottom:'6px'}},['🚚 Shipping Zones']),
          el('a',{cls:'hbtn',href:SITE_URL+'/wp-admin/edit.php?post_type=shop_order',target:'_blank',style:{display:'block'}},['All WC Orders']),
        ]),
      ]),
      // ── Reports PIN card ─────────────────────────────────────────
      el('div',{cls:'hrep-card',style:{maxWidth:'600px',marginTop:'18px'}},[
        el('h3',{cls:'hrep-title'},['Budget tracker access']),
        el('div',{cls:'hform'},[
          el('div',{style:{marginTop:'16px',borderTop:'1px solid #e2e8f0',paddingTop:'14px'}},[
            (function(){
              var bpin=el('input',{cls:'hinp',type:'password',placeholder:'4–6 digit PIN',value:vals.budget_pin||'',style:{maxWidth:'200px',letterSpacing:'4px',fontSize:'18px',textAlign:'center'}});
              bpin.addEventListener('input',function(){vals.budget_pin=bpin.value.replace(/\D/g,'').slice(0,6);bpin.value=vals.budget_pin;});
              bpin.addEventListener('keydown',function(e){e.stopPropagation();});
              return el('div',{cls:'hfield'},[
                el('label',{cls:'hlbl'},['Budget Tracker PIN (4–6 digits)']),
                bpin,
                el('p',{style:{fontSize:'11px',color:'#9ca3af',marginTop:'4px'}},['Protects the Budget & Sales Tracker. Leave blank for no PIN.']),
              ]);
            })(),
            el('button',{cls:'hbtn hbtn-primary',style:{marginTop:'8px'},onClick:function(){
              api('/settings',{method:'POST',body:JSON.stringify({budget_pin:vals.budget_pin||''})}).then(function(){
                CFG.budget_pin=vals.budget_pin||'';
                S.budgetAuth=false;
                toast('Budget PIN saved!','ok');
              }).catch(function(e){toast(e.message,'err');});
            }},['💾 Save Budget PIN']),
          ]),
        ]),
      ]),
    ]),
  ]);
}
function sf(label,obj,key){var inp=el('input',{cls:'hinp',type:'text',value:obj[key]||''});inp.addEventListener('input',function(){obj[key]=inp.value;});inp.addEventListener('keydown',function(e){e.stopPropagation();});return el('div',{cls:'hfield'},[el('label',{cls:'hlbl'},[label]),inp]);}

// ── MODAL ────────────────────────────────────────────────────────
var MODAL_EL=null;
function openModal(title,body,size,options){
  closeModal();
  var ov=el('div',{cls:'hmodal-ov'},[]);
  var m=el('div',{cls:'hmodal hmodal-'+size},[
    el('div',{cls:'hmodal-hdr'},[
      el('span',{cls:'hmodal-title'},[title]),
      el('button',{cls:'hmodal-cls',onClick:closeModal},['✕']),
    ]),
    el('div',{cls:'hmodal-body'},[body]),
  ]);
  ov.appendChild(m);
  ov.addEventListener('click',function(e){if(e.target===ov&&(!options||options.closeOnBackdrop!==false))closeModal();});
  D.body.appendChild(ov);
  MODAL_EL=ov;
  setTimeout(function(){var f=m.querySelector('input:not([disabled])');if(f)f.focus();},60);
}
function closeModal(){if(MODAL_EL){MODAL_EL.remove();MODAL_EL=null;}}

// ── PIN LOGIN MODAL ──────────────────────────────────────────────
function showPinModal(correctPin){
  var entered='';
  var ov=el('div',{cls:'hpin-ov'},[]);
  var errEl=el('div',{cls:'hpin-err'},[]);

  function updateDisplay(){
    var disp=D.getElementById('hpin-disp');
    if(disp)disp.textContent=entered.replace(/./g,'●');
  }
  function tryPin(){
    if(entered===String(correctPin)){
      S.pinUnlocked=true;
      ov.remove();
      if(S.page==='pos')loadProducts();
    } else {
      errEl.textContent='Incorrect PIN. Try again.';
      entered='';
      updateDisplay();
    }
  }

  var disp=el('div',{cls:'hpin-display',id:'hpin-disp'},[' ']);
  var numpad=el('div',{cls:'hpin-numpad'},[]);
  ['1','2','3','4','5','6','7','8','9','✕','0','✓'].forEach(function(k){
    var b=el('button',{cls:'hpin-btn'+(k==='✓'?' hpin-ok':k==='✕'?' hpin-del':'')},[ k]);
    b.addEventListener('click',function(){
      if(k==='✓'){tryPin();}
      else if(k==='✕'){entered=entered.slice(0,-1);updateDisplay();errEl.textContent='';}
      else{entered+=k;updateDisplay();}
    });
    numpad.appendChild(b);
  });

  var inner=el('div',{cls:'hpin-box'},[
    CFG.logo_url?el('img',{src:CFG.logo_url,cls:'hpin-logo',alt:'logo'}):null,
    el('div',{cls:'hpin-title'},[CFG.store_name||'Hambelela POS']),
    el('div',{cls:'hpin-sub'},['Enter your PIN to continue']),
    disp,
    numpad,
    errEl,
  ]);
  ov.appendChild(inner);
  D.body.appendChild(ov);
  MODAL_EL=null; // don't register as modal so it can't be closed
}

// ── SMALL HELPERS ────────────────────────────────────────────────
function th(t){return el('th',{},[t]);}
function td(v){return el('td',{},[typeof v==='string'||typeof v==='number'?String(v):v]);}
function badge(c,t){return el('span',{cls:'hbadge hbadge-'+c},[t]);}
function sbadge(s){var m={completed:'green',processing:'yellow','on-hold':'blue',cancelled:'red',refunded:'red',pending:'grey'};return badge(m[s]||'grey',s);}
function scard(l,v,sub,cls){return el('div',{cls:'hscard'},[el('div',{cls:'hscard-label'},[l]),el('div',{cls:'hscard-value'+(cls?' hsc-'+cls:'')},[v]),sub?el('div',{cls:'hscard-sub'},[sub]):null]);}
function exportCSV(items){var rows=[['Name','Attributes','SKU','Price','Cost','Stock Qty','Stock Value','Retail Value']];items.forEach(function(i){rows.push(['"'+(i.name||'').replace(/"/g,'""')+'"','"'+(i.attributes||'')+'"',i.sku||'',i.price||0,i.cost||0,i.stock_qty||0,(i.stock_value||0).toFixed(2),(i.retail_value||0).toFixed(2)]);});var csv=rows.map(function(r){return r.join(',');}).join('\n');var a=D.createElement('a');a.href='data:text/csv;charset=utf-8,'+encodeURIComponent(csv);a.download='inventory-'+new Date().toISOString().slice(0,10)+'.csv';a.click();toast('Exported!','ok');}
function frow(children){return el('div',{cls:'hfrow'},children);}
function ff(label,type,obj,key){var inp=el('input',{cls:'hinp',type:type,value:obj[key]||''});inp.addEventListener('input',function(){obj[key]=inp.value;});inp.addEventListener('keydown',function(e){e.stopPropagation();});return el('div',{cls:'hfield'},[el('label',{cls:'hlbl'},[label]),inp]);}
function ffObj(label,obj,key){var inp=el('input',{cls:'hinp',type:'text',value:obj[key]||''});inp.addEventListener('input',function(){obj[key]=inp.value;});inp.addEventListener('keydown',function(e){e.stopPropagation();});return el('div',{cls:'hfield'},[el('label',{cls:'hlbl'},[label]),inp]);}
function staticField(label,value){return el('div',{cls:'hfield'},[el('label',{cls:'hlbl'},[label]),el('input',{cls:'hinp',value:value,disabled:true})]);}
function regSel(obj,key,onChange){
  var sel=el('select',{cls:'hinp'});
  NAM_REGIONS.forEach(function(r){var o=el('option',{value:r.code,selected:r.code===(obj[key]||'KH')},[r.name]);sel.appendChild(o);});
  sel.addEventListener('change',function(){obj[key]=sel.value;var r=NAM_REGIONS.find(function(x){return x.code===sel.value;});if(r&&onChange)onChange(r);});
  return el('div',{cls:'hfield'},[el('label',{cls:'hlbl'},['Region']),sel]);
}

// ── COUPON ───────────────────────────────────────────────────────
function applyCoupon(){
  var code=(S.coupon||'').trim();
  if(!code){toast('Enter a coupon code','err');return;}
  api('/coupon?code='+encodeURIComponent(code)).then(function(d){
    S.couponData=d;
    var c=D.getElementById('hcart');if(c)updateCartEl(c);else redraw();
    toast('Coupon applied: '+d.code,'ok');
  }).catch(function(e){toast('Coupon: '+e.message,'err');});
}

// ── BARCODE SCANNER ──────────────────────────────────────────────
function handleBarcode(code){
  // Search by SKU or barcode field
  var p=S.products.find(function(p){
    if(p.sku===code)return true;
    // Check variations
    if(p.variations){
      var v=p.variations.find(function(v){return v.sku===code;});
      if(v)return true;
    }
    return false;
  });
  if(!p){
    toast('⚠ Product not found: '+code,'err');
    // Show search with barcode
    S.srchQ=code;
    if(S.page==='pos'){var grid=D.getElementById('hpgrid');if(grid)updateGrid(grid);}
    return;
  }
  // Check for matching variation
  if(p.variations){
    var vm=p.variations.find(function(v){return v.sku===code;});
    if(vm){addToCart(p,vm);toast('Added: '+p.name+' ('+code+')','ok');return;}
  }
  if(p.type==='variable'&&p.variations&&p.variations.length>1){
    showVarModal(p);
  } else {
    addToCart(p,null);
    toast('Added: '+p.name,'ok');
  }
}

// ── OFFLINE QUEUE ────────────────────────────────────────────────
function queueOfflineOrder(payload){
  S.offlineQueue.push({payload:payload,time:new Date().toISOString()});
  try{localStorage.setItem('hpos_offline',JSON.stringify(S.offlineQueue));}catch(e){}
  toast('Order saved offline ('+S.offlineQueue.length+' queued)','info');
}

function syncOfflineQueue(){
  if(!S.offlineQueue.length||!S.isOnline)return;
  var q=S.offlineQueue.slice();
  S.offlineQueue=[];
  try{localStorage.removeItem('hpos_offline');}catch(e){}
  var done=0,fail=0;
  function next(){
    if(!q.length){
      toast('Synced '+(done)+' offline orders'+(fail?' ('+fail+' failed)':''),'ok');
      redraw();return;
    }
    var item=q.shift();
    api('/orders',{method:'POST',body:JSON.stringify(item.payload)}).then(function(){
      done++;next();
    }).catch(function(){
      fail++;S.offlineQueue.push(item);
      try{localStorage.setItem('hpos_offline',JSON.stringify(S.offlineQueue));}catch(e){}
      next();
    });
  }
  next();
}

// ── CASH DRAWER ──────────────────────────────────────────────────
function drawerPage(){
  return el('div',{cls:'hpage',style:{overflow:'hidden',display:'flex',flexDirection:'column'}},[
    el('div',{cls:'hpage-head'},[el('h2',{cls:'hpage-title'},['💰 Cash Drawer'])]),
    el('div',{style:{flex:'1',overflowY:'auto',padding:'16px 20px'}},[
      S.cashSession?openDrawerView():closedDrawerView(),
    ]),
  ]);
}

function closedDrawerView(){
  var openAmt='';
  var wrap=el('div',{style:{maxWidth:'480px'}},[
    el('div',{cls:'hrep-card'},[
      el('h3',{cls:'hrep-title'},['Open Register']),
      el('p',{style:{fontSize:'13px',color:'#6b7280',marginBottom:'14px'}},['Enter your opening cash balance to start the session.']),
      el('div',{cls:'hfield'},[
        el('label',{cls:'hlbl'},['Opening Cash Balance (N$)']),
        (function(){var i=el('input',{cls:'hinp',type:'number',placeholder:'0.00',min:'0'});i.addEventListener('input',function(){openAmt=i.value;});i.addEventListener('keydown',function(e){e.stopPropagation();});return i;})(),
      ]),
      el('button',{cls:'hbtn hbtn-primary',style:{marginTop:'12px'},onClick:function(){
        var amt=parseFloat(openAmt)||0;
        S.cashSession={open:amt,cashier:CASHIER,openTime:new Date().toISOString(),sales:[],deposits:[],withdrawals:[]};
        toast('Register opened with '+fmt(amt),'ok');redraw();
      }},['✅ Open Register']),
    ]),
  ]);
  // Show summary of recent sessions if stored
  var sessions=[];
  try{sessions=JSON.parse(localStorage.getItem('hpos_sessions')||'[]');}catch(e){}
  if(sessions.length){
    var hist=el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
      el('h3',{cls:'hrep-title'},['Recent Sessions']),
      el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},[th('Date'),th('Cashier'),th('Opening'),th('Closing'),th('Cash Sales'),th('Diff')])]),
        el('tbody',{},sessions.slice(-10).reverse().map(function(s){
          var diff=(parseFloat(s.closing)||0)-(parseFloat(s.expected)||0);
          return el('tr',{},[
            td(fdateOnly(s.openTime)),td(s.cashier||'—'),td(fmt(s.open||0)),
            td(fmt(s.closing||0)),td(fmt(s.cashSales||0)),
            td(el('span',{style:{color:Math.abs(diff)>1?'#dc2626':'#16a34a',fontWeight:'600'}},[diff>=0?'+'+fmt(diff):fmt(diff)])),
          ]);
        })),
      ]),
    ]);
    wrap.appendChild(hist);
  }
  return wrap;
}

function openDrawerView(){
  var sess=S.cashSession;
  var cashSales=sess.sales.filter(function(s){return s.method==='cash';}).reduce(function(t,s){return t+(parseFloat(s.amount)||0);},0);
  var expected=(parseFloat(sess.open)||0)+cashSales;
  var closeAmt='';var closeReason='';
  return el('div',{style:{maxWidth:'560px'}},[
    // Session info
    el('div',{cls:'hsumcards',style:{marginBottom:'14px'}},[
      scard('Opening Balance',fmt(sess.open),''),
      scard('Cash Sales',fmt(cashSales),sess.sales.length+' transactions'),
      scard('Expected Closing',fmt(expected),''),
    ]),
    el('div',{cls:'hrep-card'},[
      el('h3',{cls:'hrep-title'},['Session: Opened '+fdateOnly(sess.openTime)+' by '+sess.cashier]),
      el('p',{style:{fontSize:'12px',color:'#6b7280',marginBottom:'14px'}},['Session is open. Count cash and close when done.']),
      el('div',{cls:'hfrow'},[
        el('div',{cls:'hfield'},[
          el('label',{cls:'hlbl'},['Actual Closing Cash (N$)']),
          (function(){var i=el('input',{cls:'hinp',type:'number',placeholder:'0.00',min:'0'});i.addEventListener('input',function(){closeAmt=i.value;});i.addEventListener('keydown',function(e){e.stopPropagation();});return i;})(),
        ]),
        el('div',{cls:'hfield'},[
          el('label',{cls:'hlbl'},['Notes']),
          (function(){var i=el('input',{cls:'hinp',type:'text',placeholder:'Optional notes...'});i.addEventListener('input',function(){closeReason=i.value;});i.addEventListener('keydown',function(e){e.stopPropagation();});return i;})(),
        ]),
      ]),
      el('button',{cls:'hbtn hbtn-danger',style:{marginTop:'12px'},onClick:function(){
        var actual=parseFloat(closeAmt)||0;
        var diff=actual-expected;
        var closed=Object.assign({},sess,{closing:actual,expected:expected,diff:diff,notes:closeReason,closeTime:new Date().toISOString(),cashSales:cashSales});
        // Save to history
        try{var hist=JSON.parse(localStorage.getItem('hpos_sessions')||'[]');hist.push(closed);localStorage.setItem('hpos_sessions',JSON.stringify(hist.slice(-50)));}catch(e){}
        S.cashSession=null;
        toast('Register closed. Difference: '+(diff>=0?'+':'')+fmt(diff),(Math.abs(diff)>10?'err':'ok'));
        redraw();
      }},['🔒 Close Register']),
    ]),
    // Transaction log
    sess.sales.length?el('div',{cls:'hrep-card',style:{marginTop:'14px'}},[
      el('h3',{cls:'hrep-title'},['Today\'s Transactions']),
      el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},[th('Time'),th('Method'),th('Amount')])]),
        el('tbody',{},sess.sales.map(function(s){
          return el('tr',{},[td(new Date(s.time).toLocaleTimeString()),td(s.method),td(fmt(s.amount))]);
        }).reverse()),
      ]),
    ]):null,
  ]);
}

// ── REFUNDS PAGE ─────────────────────────────────────────────────
function refundsPage(){
  return el('div',{cls:'hpage',style:{overflow:'hidden',display:'flex',flexDirection:'column'}},[
    el('div',{cls:'hpage-head'},[
      el('h2',{cls:'hpage-title'},['↩ Refunds & Returns']),
      el('div',{cls:'hpage-acts'},[
        el('button',{cls:'hbtn',onClick:function(){fetchOrders();toast('Orders refreshed','ok');}},['Refresh']),
      ]),
    ]),
    el('div',{style:{flex:'1',overflowY:'auto',padding:'16px 20px'}},[
      el('p',{style:{fontSize:'13px',color:'#6b7280',marginBottom:'14px'}},['Search an order below to issue a refund and restock items.']),
      refundsSearchPanel(),
    ]),
  ]);
}

function refundsSearchPanel(){
  var srch='';
  var results=el('div',{});
  var wrap=el('div',{cls:'hrep-card',style:{maxWidth:'700px'}},[
    el('h3',{cls:'hrep-title'},['Search Order']),
    el('div',{cls:'hfrow'},[
      (function(){
        var i=el('input',{cls:'hinp',type:'text',placeholder:'Order # or customer name...'});
        i.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Enter')doSearch();});
        i.addEventListener('input',function(){srch=i.value;});
        return i;
      })(),
      el('button',{cls:'hbtn hbtn-primary',onClick:function(){doSearch();}},['Search']),
    ]),
    results,
  ]);
  function doSearch(){
    if(!srch.trim())return;
    results.innerHTML='';
    results.appendChild(el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Searching...']));
    var allOrders=S.orders;
    var q=srch.trim().toLowerCase();
    var found=allOrders.filter(function(o){
      return String(o.number).includes(q)||(o.billing&&(o.billing.first_name+' '+o.billing.last_name).toLowerCase().includes(q));
    });
    // Also fetch if orders not loaded yet
    if(!allOrders.length){
      api('/orders?per_page=200').then(function(d){
        S.orders=Array.isArray(d)?d:[];
        var f=S.orders.filter(function(o){return String(o.number).includes(q)||(o.billing&&(o.billing.first_name+' '+o.billing.last_name).toLowerCase().includes(q));});
        showRefundResults(results,f);
      }).catch(function(e){results.textContent='Error: '+e.message;});
    } else {
      showRefundResults(results,found);
    }
  }
  return wrap;
}

function showRefundResults(container,orders){
  container.innerHTML='';
  if(!orders.length){container.appendChild(el('p',{style:{color:'#9ca3af',padding:'14px',textAlign:'center'}},['No orders found.']));return;}
  orders.slice(0,20).forEach(function(o){
    var b=o.billing||{};
    var row=el('div',{cls:'hcust-row',style:{cursor:'pointer'}},[
      el('div',{cls:'hcust-av',style:{background:'#fee2e2',color:'#dc2626'}},['↩']),
      el('div',{cls:'hcust-info'},[
        el('div',{cls:'hcust-name'},['Order #'+o.number+' — '+(b.first_name?b.first_name+' '+b.last_name:'Guest')]),
        el('div',{cls:'hcust-email'},[fdateOnly(o.date)+' · '+fmt(o.total)+' · '+o.status]),
      ]),
      el('div',{},[sbadge(o.status)]),
    ]);
    row.addEventListener('click',function(){showRefundModal(o);});
    container.appendChild(row);
  });
}

function showRefundModal(order){
  var selected={};  // itemId → qty to refund
  var reason='';
  var restockAll=true;
  var items=order.items||[];

  function buildBody(){
    var b=order.billing||{};
    return el('div',{},[
      el('div',{cls:'hdetail-grid',style:{marginBottom:'14px'}},[
        el('div',{},[rrow('Order:','#'+order.number),rrow('Date:',fdateOnly(order.date)),rrow('Status:',order.status),rrow('Total:',fmt(order.total))]),
        el('div',{},[b.first_name?rrow('Customer:',(b.first_name+' '+b.last_name).trim()):null,b.phone?rrow('Phone:',b.phone):null,b.email&&!isFakeEmail(b.email)?rrow('Email:',b.email):null]),
      ]),
      el('p',{cls:'hform-section'},['Select items to refund:']),
      el('div',{cls:'htable-wrap'},[
        el('table',{cls:'htbl'},[
          el('thead',{},[el('tr',{},[th('Item'),th('Ordered'),th('Price'),th('Refund Qty')])]),
          el('tbody',{},items.map(function(item){
            if(!selected[item.id])selected[item.id]=0;
            var qInput=el('input',{cls:'hinp',type:'number',min:'0',max:String(item.qty),value:'0',style:{width:'70px'}});
            qInput.addEventListener('input',function(){selected[item.id]=Math.min(parseInt(qInput.value)||0,item.qty);});
            qInput.addEventListener('keydown',function(e){e.stopPropagation();});
            return el('tr',{},[td(item.name),td(String(item.qty)),td(fmt(item.price)),td(qInput)]);
          })),
        ]),
      ]),
      el('div',{cls:'hfield',style:{marginTop:'12px'}},[
        el('label',{cls:'hlbl'},['Refund Reason']),
        (function(){var i=el('input',{cls:'hinp',type:'text',placeholder:'Customer return, defective, etc.'});i.addEventListener('input',function(){reason=i.value;});i.addEventListener('keydown',function(e){e.stopPropagation();});return i;})(),
      ]),
      el('label',{cls:'hdiff-lbl',style:{marginTop:'8px'}},[
        el('input',{type:'checkbox',checked:true,onChange:function(e){restockAll=e.target.checked;}}),
        ' Restock items automatically',
      ]),
      el('div',{cls:'hr-acts',style:{marginTop:'14px'}},[
        el('button',{cls:'hbtn hbtn-danger',onClick:function(){
          var refItems=items.filter(function(i){return (selected[i.id]||0)>0;});
          if(!refItems.length){toast('Select at least one item to refund','err');return;}
          var refTotal=refItems.reduce(function(s,i){return s+(selected[i.id]||0)*i.price;},0);
          var payload={order_id:order.id,items:refItems.map(function(i){return{id:i.id,line_item_id:i.id,qty:selected[i.id],price:i.price,name:i.name};}),reason:reason,restock:restockAll,total:refTotal};
          api('/refund',{method:'POST',body:JSON.stringify(payload)}).then(function(res){
            closeModal();
            toast('Refund of '+fmt(refTotal)+' issued','ok');
            // Refresh orders
            fetchOrders();
          }).catch(function(e){toast('Refund error: '+e.message,'err');});
        }},['↩ Issue Refund']),
        el('button',{cls:'hbtn',onClick:closeModal},['Cancel']),
      ]),
    ]);
  }
  openModal('Refund Order #'+order.number,buildBody(),'lg');
}

// ── HOOK: track cash sales in drawer session ──────────────────────
function recordDrawerSale(method,amount){
  if(S.cashSession&&method==='cash'){
    S.cashSession.sales.push({method:method,amount:amount,time:new Date().toISOString()});
  }
}

// ── CSS ──────────────────────────────────────────────────────────
function injectCSS(){
  if(D.getElementById('hpos-css'))return;
  var s=D.createElement('style');
  s.id='hpos-css';
  s.textContent=`
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&family=Nunito:wght@400;600;700;800&display=swap');
*{box-sizing:border-box;margin:0;padding:0;}
:root{
  --g1:#4FB8D3;--g2:#7CC8D6;--g3:#84AEEF;
  --acc:#4FB8D3;--acc2:#7CC8D6;--accd:#247E94;
  --bg:#F7FBFC;--sur:#FFFFFF;--sur2:#EEF8FB;--sur3:#D8E8FF;
  --bd:#E6EEF2;--bd2:#CDEFF4;
  --tx:#243B53;--tx2:#3F5265;--tx3:#6B7C93;--tx4:#94A3B8;
  --red:#E76F6F;--redl:#FFF1F1;--yel:#F5C84C;--yell:#FFF8DE;
  --blu:#84AEEF;--blul:#D8E8FF;--grn:#55A96F;--grnl:#C8E6C9;
  --peach:#F8D9C3;--lav:#DCCFF2;--ice:#EEF8FB;--mint:#C8E6C9;
  --sh:0 10px 24px rgba(36,59,83,.06),0 1px 2px rgba(36,59,83,.04);
  --sh2:0 14px 32px rgba(36,59,83,.10),0 2px 6px rgba(36,59,83,.05);
  --shlg:0 24px 60px rgba(36,59,83,.16),0 8px 18px rgba(36,59,83,.08);
  --r:16px;--rsm:12px;--rxs:9px;
}
body,#hpos-root{font-family:'Poppins','Nunito',sans-serif;font-size:14px;background:var(--bg);color:var(--tx);height:100%;}
#hpos-root{display:block;}

/* ── APP SHELL ── */
.happ{display:flex;height:100vh;width:100vw;overflow:hidden;background:linear-gradient(180deg,#4FB8D3 0%,#7CC8D6 100%);}

/* ── SIDEBAR ── */
.hsb{width:220px;flex-shrink:0;background:linear-gradient(180deg,#4FB8D3 0%,#6ECBDD 100%);display:flex;flex-direction:column;padding:0;box-shadow:10px 0 28px rgba(79,184,211,.16);z-index:2;}
.hsblogo{display:flex;align-items:center;gap:10px;padding:18px 16px 14px;border-bottom:1px solid rgba(255,255,255,.22);}
.hsblogoico{width:36px;height:36px;border-radius:12px;background:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;color:#4FB8D3;flex-shrink:0;box-shadow:0 10px 22px rgba(36,59,83,.12);}
.hsblogoname{font-size:13px;font-weight:700;color:#fff;line-height:1.2;}
.hsb-collapse{margin-left:auto;width:26px;height:26px;border-radius:9px;border:1px solid rgba(255,255,255,.34);background:rgba(255,255,255,.2);color:#fff;font-size:18px;font-weight:800;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:all .16s ease;}
.hsb-collapse:hover{background:#fff;color:#247E94;}
.hsb.collapsed{width:68px;}
.hsb.collapsed .hsblogo{justify-content:center;padding:14px 8px;gap:0;flex-wrap:wrap;}
.hsb.collapsed .hsblogoname,.hsb.collapsed .hsblogo div[style],.hsb.collapsed .hsbcinfo,.hsb.collapsed .hsbnav-label,.hsb.collapsed .hoffline-banner{display:none!important;}
.hsb.collapsed .hsblogoico{width:34px;height:34px;}
.hsb.collapsed .hsb-collapse{margin:8px 0 0;width:30px;height:24px;font-size:18px;}
.hsb.collapsed .hsbnav{align-items:center;padding:8px 7px;gap:5px;}
.hsb.collapsed .hsbnav-item{width:46px;height:42px;justify-content:center;padding:0;border-radius:12px;gap:0;}
.hsb.collapsed .hsbcashier{justify-content:center;padding:8px;}
.hsb.collapsed .hsbcav{width:32px;height:32px;}
.hsbnav{flex:1;padding:10px 10px;display:flex;flex-direction:column;gap:2px;}
.hsbnav-item{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:var(--rsm);background:transparent;border:none;cursor:pointer;color:rgba(255,255,255,.76);font-family:'Poppins','Nunito',sans-serif;font-size:13px;font-weight:500;text-align:left;transition:all .18s ease;width:100%;position:relative;overflow:hidden;}
.hsbnav-item:hover{background:rgba(255,255,255,.18);color:#fff;transform:translateX(2px);}
.hsbnav-item.active{background:#fff;color:#247E94;box-shadow:0 12px 28px rgba(36,59,83,.14);}
.hsbnav-item.active:hover{background:#fff;color:#247E94;}
.hsbnav-item:nth-child(5).active,.hsbnav-item:nth-child(5):hover{background:var(--mint);color:#247E5B;}
.hsbnav-item:nth-child(6).active,.hsbnav-item:nth-child(6):hover{background:var(--blul);color:#376EBA;}
.hsbnav-item:nth-child(11).active,.hsbnav-item:nth-child(11):hover{background:var(--lav);color:#624C8E;}
.hsbnav-icon{font-size:16px;flex-shrink:0;width:20px;text-align:center;}
.hsbnav-label{font-size:12px;font-weight:500;}
.hsbfoot{padding:12px 10px;border-top:1px solid rgba(255,255,255,.08);}
.hsbcashier{display:flex;align-items:center;gap:9px;padding:9px 10px;border-radius:var(--rsm);background:rgba(255,255,255,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);}
.hsbcav{width:32px;height:32px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#4FB8D3;flex-shrink:0;}
.hsbcname{font-size:12px;font-weight:600;color:#fff;}
.hsbcloc{font-size:10px;color:rgba(255,255,255,.45);}

/* ── CONTENT ── */
.hcontent{flex:1;overflow:hidden;display:flex;flex-direction:column;background:var(--bg);}

/* ══ POS LAYOUT ══ */
.hpos{display:flex;flex:1;overflow:hidden;gap:0;}

/* ── PRODUCT PANEL ── */
.hpanel{flex:1;display:flex;flex-direction:column;overflow:hidden;background:var(--bg);}
.hpanelhead{display:flex;align-items:center;justify-content:space-between;padding:16px 20px 12px;background:rgba(255,255,255,.92);border-bottom:1px solid var(--bd);box-shadow:0 1px 0 rgba(36,59,83,.03);}
.hpaneltitle{font-size:18px;font-weight:700;}
.hpanelmeta{font-size:12px;color:var(--tx3);}
.hsrchwrap{padding:10px 18px 0;}
.hsrch{width:100%;padding:10px 15px;border:1.5px solid var(--bd);border-radius:var(--r);background:#fff;font-size:13px;color:var(--tx);outline:none;font-family:'Poppins','Nunito',sans-serif;transition:all .18s ease;box-shadow:var(--sh);}
.hsrch:focus{border-color:var(--acc);box-shadow:0 0 0 4px rgba(79,184,211,.13),var(--sh);}
.hcatbar{display:flex;gap:6px;padding:10px 18px 0;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;flex-shrink:0;}
.hcatbar::-webkit-scrollbar{display:none;}
.hcatbtn{padding:7px 16px;border-radius:999px;border:1.5px solid var(--bd);background:var(--sur);color:var(--tx3);font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;transition:all .18s ease;font-family:'Poppins','Nunito',sans-serif;flex-shrink:0;box-shadow:0 6px 16px rgba(36,59,83,.04);}
.hcatbtn:hover{border-color:var(--acc);color:var(--accd);transform:translateY(-1px);}
.hcatbtn.active{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:700;box-shadow:0 10px 22px rgba(79,184,211,.22);}

/* ── PRODUCT GRID — spacious cards matching image 3 */
.hpgrid{flex:1;overflow-y:auto;padding:16px 20px;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px;align-content:start;}
.hpgrid::-webkit-scrollbar{width:4px;}
.hpgrid::-webkit-scrollbar-thumb{background:var(--bd2);border-radius:4px;}
.hpcard{background:#fff;border:1px solid var(--bd);border-radius:16px;cursor:pointer;transition:box-shadow .22s ease,transform .18s ease,border-color .18s ease;overflow:hidden;position:relative;animation:fadeIn .2s ease both;box-shadow:var(--sh);}
@keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.hpcard:hover{box-shadow:var(--sh2);transform:translateY(-3px);border-color:var(--bd2);}
/* Square image — white bg, full product visible like image 3 */
.hpcard-img{width:100%;aspect-ratio:1/1;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:10px 10px 0 0;}
.hpos-card-img{position:relative;display:block;width:100%;overflow:hidden;flex-shrink:0;}
/* Force square on all product card image wrappers in POS grid */
#hpgrid .hpos-img-wrap{width:100%;aspect-ratio:1/1;background:#f8f9fa;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;}
#hpgrid .hpos-img-wrap img{width:100%;height:100%;object-fit:contain;display:block;}
.hpos-card-img::before{content:'';display:block;padding-top:100%;}
.hpos-card-img img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;}
.hpos-card-img>div{position:absolute;top:0;left:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;}
.hpcard-img img{width:100%;height:100%;object-fit:contain;transition:transform .3s;}
.hpcard:hover .hpcard-img img{transform:scale(1.04);}
.hpcard-ph{font-size:36px;color:#ddd;}
.hpcard-body{padding:12px 14px 15px;border-top:1px solid var(--bd);}
.hpcard-name{font-size:13px;font-weight:700;line-height:1.35;color:var(--tx);margin-bottom:5px;}
.hpcard-var{font-size:10px;color:#376EBA;background:var(--blul);display:inline-block;padding:3px 8px;border-radius:999px;margin-bottom:5px;font-weight:700;}
.hpcard-price{font-size:14px;font-weight:800;color:var(--tx);}
.hpcard-stock{font-size:10px;color:#16a34a;margin-top:2px;}
.hpcard-stock.hlow{color:#d97706;}
.hpcard-stock.hout{color:#dc2626;}
.hpcard-add{position:absolute;top:9px;right:9px;width:28px;height:28px;border-radius:50%;background:var(--acc);color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;opacity:0;transition:opacity .15s;box-shadow:0 10px 20px rgba(79,184,211,.26);}
.hpcard:hover .hpcard-add{opacity:1;}
.hempty{grid-column:1/-1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:70px;color:#9ca3af;gap:10px;font-size:14px;}
.hempty2{display:flex;align-items:center;justify-content:center;flex:1;color:#6b7280;font-size:14px;padding:40px;}

/* ── CART ── */
.hcart{width:380px;flex-shrink:0;display:flex;flex-direction:column;overflow:hidden;background:var(--sur);border-left:1px solid var(--bd);box-shadow:-12px 0 28px rgba(36,59,83,.07);}
.hcart-head{padding:14px 16px;border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;flex-shrink:0;background:linear-gradient(135deg,#4FB8D3,#84AEEF);}
.hcart-title{font-size:14px;font-weight:700;color:#fff;}
.hcart-ref{font-size:11px;font-weight:600;color:rgba(255,255,255,.5);background:rgba(255,255,255,.1);padding:3px 9px;border-radius:20px;}
.hcart-cust{padding:9px 14px;display:flex;align-items:center;gap:8px;cursor:pointer;background:var(--sur2);border-bottom:1px solid var(--bd);transition:background .15s;flex-shrink:0;}
.hcart-cust:hover{background:var(--ice);}
.hcart-cust-ico{font-size:16px;flex-shrink:0;}
.hcart-cust-info{flex:1;}
.hcart-cust-name{font-size:12px;font-weight:600;color:var(--tx);}
.hcart-cust-sub{font-size:10px;color:var(--tx3);}
.hcart-cust-addr{background:var(--blul);color:var(--blu);border:none;border-radius:4px;padding:2px 7px;font-size:10px;font-weight:600;cursor:pointer;}
.hshowgrounds-toggle{min-height:36px;padding:7px 14px;display:flex;align-items:center;gap:8px;background:#fff;border-bottom:1px solid var(--bd);cursor:pointer;user-select:none;flex-shrink:0;}
.hshowgrounds-toggle:hover{background:var(--ice);}
.hshowgrounds-toggle input{position:absolute;opacity:0;pointer-events:none;}
.hshowgrounds-box{width:17px;height:17px;border:2px solid var(--bd);border-radius:4px;background:#fff;color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;line-height:1;flex-shrink:0;transition:all .15s;}
.hshowgrounds-toggle input:checked+.hshowgrounds-box{background:var(--acc);border-color:var(--acc);box-shadow:0 0 0 3px rgba(79,184,211,.12);}
.hshowgrounds-toggle input:focus-visible+.hshowgrounds-box{outline:2px solid var(--blu);outline-offset:2px;}
.hshowgrounds-label{font-size:12px;font-weight:700;color:var(--tx);}
.hshowgrounds-note{margin-left:auto;font-size:9px;font-weight:600;color:var(--blu);white-space:nowrap;}
.hcust-card{padding:6px 14px;border-bottom:1px solid var(--bd);background:#f9fafb;flex-shrink:0;}
.hcust-card-row{font-size:11px;color:var(--tx2);margin-bottom:2px;display:flex;align-items:center;gap:4px;}
.hcust-card-row b{flex-shrink:0;}
.hcart-items{flex:1;overflow-y:auto;min-height:140px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;}
.hcart-items::-webkit-scrollbar{width:3px;}
.hcart-items::-webkit-scrollbar-thumb{background:var(--bd);border-radius:3px;}
.hcart-items::-webkit-scrollbar-track{background:transparent;}
.hcart-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:6px;color:var(--tx4);}
.hcart-empty p{font-size:13px;font-weight:600;}.hcart-empty small{font-size:11px;}
.hcart-item{background:#fff;border:1.5px solid var(--bd);border-radius:var(--rsm);padding:8px 10px;display:flex;align-items:center;gap:7px;animation:slideIn .15s ease;box-shadow:0 6px 14px rgba(36,59,83,.04);}
@keyframes slideIn{from{opacity:0;transform:translateX(5px)}to{opacity:1;transform:translateX(0)}}
.hcart-item-img{width:34px;height:34px;border-radius:6px;overflow:hidden;background:var(--sur3);flex-shrink:0;display:flex;align-items:center;justify-content:center;}
.hcart-item-img img{width:100%;height:100%;object-fit:cover;}
.hcart-item-info{flex:1;min-width:0;}
.hcart-item-name{font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hcart-item-var{font-size:10px;color:var(--tx3);}
.hcart-item-price{font-size:10px;color:var(--tx3);}
.hcart-item-qty{display:flex;align-items:center;gap:4px;}
.hqbtn{width:22px;height:22px;border-radius:6px;background:var(--sur);border:1.5px solid var(--bd);color:var(--tx2);cursor:pointer;font-size:14px;display:flex;align-items:center;justify-content:center;transition:all .1s;}
.hqbtn:hover{background:var(--acc);border-color:var(--acc);color:#fff;box-shadow:0 6px 14px rgba(79,184,211,.18);}
.hqnum{font-size:12px;font-weight:700;width:18px;text-align:center;}
.hcart-item-total{font-size:11px;font-weight:700;min-width:50px;text-align:right;}
.hdelb{width:18px;height:18px;border-radius:4px;background:transparent;border:none;color:var(--tx4);cursor:pointer;font-size:12px;display:flex;align-items:center;justify-content:center;transition:color .1s;flex-shrink:0;}
.hdelb:hover{color:var(--red);}

/* ── CART FOOTER ── */
.hcart-foot{flex-shrink:0;overflow-y:auto;max-height:52vh;border-top:2px solid var(--bd);}
.hcart-foot::-webkit-scrollbar{width:3px;}
.hcart-foot::-webkit-scrollbar-thumb{background:var(--bd);border-radius:3px;}
.hcart-foot::-webkit-scrollbar-track{background:transparent;}
.hship-row{padding:7px 13px;display:flex;align-items:center;justify-content:space-between;cursor:pointer;background:var(--sur2);border-bottom:1px solid var(--bd);transition:background .15s;}
.hship-row:hover{background:#f0fdf4;}
.hship-row.hship-walkin{cursor:default;background:#f0fdf4;}
.hship-row.hship-walkin .hship-label,.hship-row.hship-walkin .hship-cost{color:#15803d;font-weight:700;}
.hship-label{font-size:11px;color:var(--tx3);}
.hship-cost{font-size:11px;font-weight:700;}
.hdisc-row{padding:6px 13px;border-bottom:1px solid var(--bd);display:flex;gap:5px;}
.hdisc-inp{flex:1;padding:5px 8px;border:1.5px solid var(--bd);border-radius:var(--rxs);background:#fff;font-size:12px;color:var(--tx);outline:none;font-family:'Poppins','Nunito',sans-serif;transition:all .15s;}
.hdisc-inp:focus{border-color:var(--acc);}
.hdisc-btn{padding:5px 9px;background:#fff;border:1.5px solid var(--bd);border-radius:var(--rxs);font-size:11px;color:var(--tx2);cursor:pointer;transition:all .15s;font-family:'Poppins','Nunito',sans-serif;}
.hdisc-btn.active{background:var(--ice);border-color:var(--acc);color:var(--accd);}
.htotals{padding:8px 13px;border-bottom:1px solid var(--bd);}
.htrow{display:flex;justify-content:space-between;margin-bottom:3px;font-size:11px;color:var(--tx3);}
.htrow-warn{color:var(--yel);}
.htval{font-weight:600;color:var(--tx2);}
.htotal-grand{display:flex;justify-content:space-between;align-items:center;border-top:1.5px solid var(--bd);padding-top:7px;margin-top:5px;}
.htotal-grand>span:first-child{font-size:13px;font-weight:700;}
.htotal-amt{font-size:18px;font-weight:800;color:var(--accd);font-variant-numeric:tabular-nums;}
/* Payment */
.hpay-section{padding:7px 13px;border-bottom:1px solid var(--bd);}
.hpay-label{font-size:10px;font-weight:700;color:var(--tx3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px;}
.hpay-grid{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;}
.hpay-btn{flex:1;min-width:55px;padding:6px 4px;background:#fff;border:1.5px solid var(--bd);border-radius:var(--rxs);font-size:8px;font-weight:700;color:var(--tx3);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px;transition:all .15s;font-family:'Poppins','Nunito',sans-serif;}
.hpay-btn:hover{border-color:var(--acc);color:var(--accd);}
.hpay-btn.active{background:var(--acc);border-color:var(--acc);color:#fff;box-shadow:0 10px 20px rgba(79,184,211,.22);}
.hpay-icon{font-size:14px;}
.hpay-name{font-size:8px;}
/* Split payment */
.hsplit-toggle{font-size:11px;color:var(--tx2);cursor:pointer;display:flex;align-items:center;gap:6px;font-weight:500;}
.hsplit-box{background:var(--sur2);border:1.5px solid var(--bd);border-radius:var(--rsm);padding:8px;margin-top:6px;display:flex;flex-direction:column;gap:5px;}
.hsplit-row{display:flex;align-items:center;gap:6px;}
.hsplit-sum{font-size:11px;color:var(--tx3);text-align:center;padding:4px;}
.hsplit-sum.ok{color:var(--grn);font-weight:600;}
.hnote-row{padding:6px 13px;border-bottom:1px solid var(--bd);}
.hnote-inp{width:100%;padding:5px 8px;border:1.5px solid var(--bd);border-radius:var(--rxs);background:var(--sur2);font-size:11px;color:var(--tx);outline:none;font-family:'Inter',sans-serif;}
.hnote-inp:focus{border-color:var(--bd2);}
.hstatus-row{padding:6px 13px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:8px;}
.hstatus-label{font-size:10px;font-weight:700;color:var(--tx3);text-transform:uppercase;white-space:nowrap;}
.hsel{padding:4px 7px;border:1.5px solid var(--bd);border-radius:var(--rxs);background:var(--sur2);font-size:12px;color:var(--tx2);cursor:pointer;outline:none;font-family:'Inter',sans-serif;}
.hsel-full{flex:1;}
.hactions{padding:9px 13px 13px;display:flex;gap:6px;}
.hbtn-hold{flex:0 0 auto;padding:10px 14px;background:transparent;border:1.5px solid var(--bd);border-radius:var(--rsm);color:var(--tx3);font-size:12px;font-weight:600;cursor:pointer;transition:all .15s;font-family:'Inter',sans-serif;}
.hbtn-hold:hover{border-color:var(--yel);color:var(--yel);}
.hbtn-charge{flex:1;padding:12px;background:linear-gradient(135deg,#4FB8D3,#84AEEF);border:none;border-radius:var(--r);color:#fff;font-family:'Poppins','Nunito',sans-serif;font-size:13px;font-weight:800;cursor:pointer;transition:all .2s;box-shadow:0 12px 24px rgba(79,184,211,.22);}
.hbtn-charge:hover:not(.disabled){box-shadow:0 16px 30px rgba(79,184,211,.30);transform:translateY(-1px);filter:saturate(1.04);}
.hbtn-charge.disabled{background:var(--sur3);color:var(--tx4);cursor:not-allowed;}

/* ── MODALS ── */
.hmodal-ov{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:99999;backdrop-filter:blur(4px);padding:16px;}
.hmodal{background:var(--sur);border-radius:18px;box-shadow:var(--shlg);max-height:calc(100vh - 32px);overflow:hidden;display:flex;flex-direction:column;width:100%;border:1px solid rgba(230,238,242,.9);}
.hmodal-sm{max-width:420px;}.hmodal-md{max-width:560px;}.hmodal-lg{max-width:720px;}
.hmodal::-webkit-scrollbar{width:4px;}
.hmodal::-webkit-scrollbar-thumb{background:var(--bd);border-radius:4px;}
.hmodal-hdr{padding:14px 18px;border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;flex-shrink:0;background:var(--sur);z-index:1;}
.hmodal-title{font-size:15px;font-weight:700;}
.hmodal-cls{width:28px;height:28px;border-radius:7px;background:var(--sur2);border:none;color:var(--tx3);cursor:pointer;font-size:15px;display:flex;align-items:center;justify-content:center;transition:all .15s;}
.hmodal-cls:hover{background:var(--redl);color:var(--red);}
.hmodal-body{padding:16px 18px;overflow-y:auto;flex:1;min-height:0;}
.hmodal-tabcontent{margin-top:10px;}

/* ── TABS ── */
.htabs{display:flex;gap:5px;border-bottom:1.5px solid var(--bd);padding-bottom:8px;}
.htab{padding:6px 14px;border-radius:var(--rsm) var(--rsm) 0 0;border:1.5px solid transparent;background:transparent;color:var(--tx3);font-size:13px;font-weight:500;cursor:pointer;transition:all .15s;font-family:'Inter',sans-serif;}
.htab.active{background:var(--acc);color:#fff;border-color:var(--acc);box-shadow:0 8px 18px rgba(79,184,211,.18);}

/* ── FORMS ── */
.hform{display:flex;flex-direction:column;gap:0;}
.hfrow{display:flex;gap:10px;}
.hfrow>.hfield{flex:1;}
.hfield{margin-bottom:10px;flex:1;}
.hlbl{display:block;font-size:10px;font-weight:700;color:var(--tx3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:3px;}
.hinp{width:100%;padding:8px 11px;border:1.5px solid var(--bd);border-radius:var(--rsm);background:#fff;font-size:13px;color:var(--tx);outline:none;font-family:'Poppins','Nunito',sans-serif;transition:all .15s;}
.hinp:focus{border-color:var(--acc);box-shadow:0 0 0 4px rgba(79,184,211,.12);}
.hinp:disabled{opacity:.6;cursor:not-allowed;}
textarea.hinp{resize:vertical;min-height:60px;}
.hform-section{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--tx3);border-bottom:1px solid var(--bd);padding-bottom:5px;margin-bottom:10px;}
.hdiff-lbl{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:500;color:var(--tx2);cursor:pointer;margin-bottom:8px;}
.hship-prev{background:var(--grnl);border:1.5px solid var(--grn);border-radius:var(--rsm);padding:7px 10px;font-size:12px;color:var(--accd);font-weight:600;margin-top:4px;}

/* ── CUSTOMER LIST ── */
.hcust-list{display:flex;flex-direction:column;gap:5px;max-height:260px;overflow-y:auto;margin-top:8px;}
.hcust-list::-webkit-scrollbar{width:3px;}
.hcust-list::-webkit-scrollbar-thumb{background:var(--bd);border-radius:3px;}
.hcust-row{display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:var(--rsm);border:1.5px solid var(--bd);cursor:pointer;background:var(--sur2);transition:all .15s;}
.hcust-row:hover{border-color:var(--acc);background:var(--ice);}
.hcust-av{width:36px;height:36px;border-radius:50%;background:var(--acc);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#fff;flex-shrink:0;}
.hcust-info{flex:1;}.hcust-name{font-size:13px;font-weight:600;}.hcust-email{font-size:11px;color:var(--tx3);}
.hcust-pts{font-size:12px;font-weight:700;color:var(--yel);}

/* ── SHIPPING MODAL ── */
.hship-list{display:flex;flex-direction:column;gap:6px;}
.hship-opt{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:var(--rsm);border:1.5px solid var(--bd);cursor:pointer;background:var(--sur2);transition:all .15s;}
.hship-opt:hover,.hship-opt.selected{border-color:var(--acc);background:var(--grnl);}
.hship-radio{width:16px;height:16px;border-radius:50%;border:2px solid var(--bd2);flex-shrink:0;}
.hship-radio.on{border-color:var(--acc);background:var(--acc);box-shadow:inset 0 0 0 3px #fff;}
.hship-optinfo{flex:1;}.hship-zone{font-size:9px;color:var(--tx3);font-weight:700;text-transform:uppercase;}.hship-title{font-size:13px;font-weight:600;}
.hship-optcost{font-size:14px;font-weight:700;}
.hcustship{border-top:1px dashed var(--bd);margin-top:12px;padding-top:12px;}

/* ── PAYMENT MODAL ── */
.hpayamt{background:var(--sur2);border:1.5px solid var(--bd);border-radius:var(--rsm);padding:12px 15px;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:14px;color:var(--tx3);}
.hpayamt strong{font-size:22px;font-weight:800;color:var(--g1);}
.hsplitinfo{background:var(--sur2);border:1.5px solid var(--bd);border-radius:var(--rsm);padding:10px;margin-bottom:10px;font-size:12px;display:flex;flex-direction:column;gap:4px;}
.hcashdisplay{background:linear-gradient(135deg,#4FB8D3,#84AEEF);border-radius:var(--rsm);padding:14px;text-align:right;font-size:26px;font-weight:800;color:#fff;margin-bottom:6px;box-shadow:0 12px 24px rgba(79,184,211,.18);}
.hchange{background:var(--grnl);border:1.5px solid var(--grn);border-radius:var(--rsm);padding:7px 12px;display:flex;justify-content:space-between;margin-bottom:8px;}
.hchange span{font-size:12px;font-weight:600;}.hchange strong{font-size:16px;font-weight:800;}
.hchange.herr{background:var(--redl);border-color:var(--red);}
.hchange.herr span,.hchange.herr strong{color:var(--red);}
.hchange.hok span,.hchange.hok strong{color:var(--grn);}
.hnumpad{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:10px;}
.hnk{padding:14px;background:#fff;border:1.5px solid var(--bd);border-radius:var(--rsm);font-size:18px;font-weight:700;cursor:pointer;text-align:center;transition:all .1s;color:var(--tx);font-family:'Poppins','Nunito',sans-serif;box-shadow:0 6px 14px rgba(36,59,83,.04);}
.hnk:hover{background:var(--sur3);}
.hnk:active{transform:scale(.93);}
.hnk.hacc{background:var(--acc);border-color:var(--acc);color:#fff;}
.hpayicon{text-align:center;font-size:52px;margin-bottom:10px;}
.hpaydesc{text-align:center;color:var(--tx3);font-size:13px;margin-bottom:14px;}
.hok{color:var(--grn);font-weight:700;}.herr{color:var(--red);font-weight:700;}

/* ── RECEIPT ── */
.hreceipt{background:#fff;color:#222;font-size:12px;line-height:1.65;padding:20px;border-radius:var(--r);margin-bottom:10px;border:1px solid var(--bd);}
.hr-hdr{text-align:center;margin-bottom:10px;}
.hr-store{font-size:18px;font-weight:800;}
.hr-sub{font-size:10px;color:#666;}
.hr-line{border:none;border-top:1px dashed #ccc;margin:8px 0;}
.hr-meta{font-size:11px;}.hr-row{display:flex;justify-content:space-between;margin-bottom:2px;}
.hr-lbl{color:#888;min-width:110px;font-weight:600;}
.hr-items-hdr{display:flex;font-size:10px;font-weight:700;text-transform:uppercase;color:#888;margin-bottom:4px;}
.hr-item{display:flex;align-items:center;margin-bottom:2px;font-size:11px;}
.hr-total{display:flex;justify-content:space-between;font-size:14px;border-top:1px solid #ccc;padding-top:6px;margin-top:5px;}
.hr-total strong{font-weight:800;}
.hr-footer{text-align:center;color:#888;font-size:11px;margin-top:10px;}
.hr-acts{display:flex;gap:8px;}

/* ── VAR MODAL ── */
.hvar-list{display:flex;flex-direction:column;gap:7px;max-height:50vh;overflow-y:auto;}
.hvar-row{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:var(--rsm);border:1.5px solid var(--bd);cursor:pointer;background:var(--sur2);transition:all .15s;}
.hvar-row:hover{border-color:var(--acc);background:var(--grnl);}
.hvar-img{width:46px;height:46px;border-radius:7px;overflow:hidden;background:var(--sur3);flex-shrink:0;display:flex;align-items:center;justify-content:center;}
.hvar-img img{width:100%;height:100%;object-fit:contain;padding:3px;}
.hvar-info{flex:1;}.hvar-attrs{display:flex;flex-wrap:wrap;gap:3px;margin-bottom:3px;}
.hchip{background:var(--grnl);color:var(--accd);font-size:10px;font-weight:600;padding:2px 7px;border-radius:4px;}
.hvar-price{font-size:14px;font-weight:700;}.hvar-stock{font-size:10px;color:var(--tx3);}
.hvar-add{background:var(--acc);color:#fff;border:none;border-radius:var(--rsm);padding:7px 14px;font-size:12px;font-weight:600;cursor:pointer;flex-shrink:0;}

/* ── PAGES ── */
.hpage{flex:1;display:flex;flex-direction:column;overflow:hidden;}
.hpage-head{padding:15px 22px;background:rgba(255,255,255,.92);border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:space-between;flex-shrink:0;box-shadow:0 1px 0 rgba(36,59,83,.03);}
.hpage-title{font-size:18px;font-weight:700;}
.hpage-meta{font-size:12px;color:var(--tx3);}
.hpage-acts{display:flex;gap:6px;align-items:center;flex-wrap:wrap;}
.hpage-body{flex:1;overflow-y:auto;padding:16px 20px;}
.htable-wrap{flex:1;overflow-y:auto;padding:14px 18px;}
.htable-wrap::-webkit-scrollbar{width:4px;}
.htable-wrap::-webkit-scrollbar-thumb{background:var(--bd);border-radius:4px;}
table.htbl{width:100%;border-collapse:separate;border-spacing:0;background:#fff;border:1px solid var(--bd);border-radius:14px;overflow:hidden;box-shadow:var(--sh);}
.htbl th{background:var(--ice);padding:10px 12px;text-align:left;font-size:10px;font-weight:800;color:var(--tx3);text-transform:uppercase;letter-spacing:.5px;border-bottom:1px solid var(--bd);}
.htbl td{padding:10px 12px;border-bottom:1px solid var(--bd);font-size:12px;color:var(--tx2);vertical-align:middle;}
.htbl tbody tr:last-child td{border-bottom:none;}
.htbl tr:hover td{background:#FAFDFE;}
.htbl-acts{display:flex;gap:4px;}
.htag{background:var(--blul);color:var(--blu);font-size:10px;font-weight:700;padding:2px 7px;border-radius:4px;}

/* ── SUMMARY CARDS ── */
.hsumcards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:14px 20px 0;}
.hscard{background:var(--sur);border:1.5px solid var(--bd);border-radius:var(--r);padding:15px;transition:all .18s ease;box-shadow:var(--sh);}
.hscard:hover{box-shadow:var(--sh2);transform:translateY(-2px);}
.hscard-label{font-size:10px;font-weight:700;color:var(--tx3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:5px;}
.hscard-value{font-size:20px;font-weight:800;color:var(--g1);}
.hscard-value.hsc-warn{color:var(--yel);}
.hscard-sub{font-size:10px;color:var(--tx3);margin-top:2px;}

/* ── HELD ── */
.hheld-list{display:flex;flex-direction:column;gap:10px;padding:14px 20px;overflow-y:auto;}
.hheld-card{background:var(--sur);border:1.5px solid var(--bd);border-radius:var(--r);padding:14px;box-shadow:var(--sh);}
.hheld-head{display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap;}
.hheld-ref{font-size:14px;font-weight:800;color:var(--g1);}
.hheld-cust{font-size:12px;color:var(--tx2);background:var(--grnl);padding:2px 8px;border-radius:4px;font-weight:600;}
.hheld-items{margin-bottom:7px;}
.hheld-item{font-size:12px;color:var(--tx2);margin-bottom:2px;}
.hheld-total{font-size:13px;font-weight:700;margin-bottom:8px;}
.hheld-acts{display:flex;gap:7px;}

/* ── REPORTS ── */
.hrep-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:14px 20px;}
.hrep-card{background:var(--sur);border:1.5px solid var(--bd);border-radius:var(--r);padding:16px;box-shadow:var(--sh);}
.hrep-title{font-size:13px;font-weight:700;margin-bottom:10px;}
.hbarchart{display:flex;gap:6px;align-items:flex-end;height:110px;overflow-x:auto;padding-top:6px;}
.hbar{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:28px;}
.hbarbg{flex:1;width:22px;background:var(--sur3);border-radius:4px;display:flex;align-items:flex-end;overflow:hidden;}
.hbarfill{width:100%;background:linear-gradient(180deg,#84AEEF,#4FB8D3);border-radius:4px;min-height:2px;transition:height .4s;}
.hbarlbl{font-size:8px;color:var(--tx3);}

/* ── INVENTORY ── */
.hinv-srch{padding:12px 20px 0;}
.hqinp{width:65px;padding:4px 7px;border:1.5px solid var(--bd);border-radius:5px;background:var(--sur2);font-size:12px;color:var(--tx);outline:none;font-family:'Inter',sans-serif;}
.hqinp:focus{border-color:var(--acc);}

/* ── DATE PICKER ── */
.hdate-inp{padding:6px 10px;border:1.5px solid var(--bd);border-radius:var(--rsm);background:var(--sur2);font-size:12px;color:var(--tx);outline:none;}
.hdate-inp:focus{border-color:var(--acc);}

/* ── DETAIL ── */
.hdetail-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;}
.hdetail-totals{text-align:right;margin-top:10px;}

/* ── BADGES ── */
.hbadge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:10px;font-weight:800;}
.hbadge-green{background:var(--grnl);color:var(--accd);}
.hbadge-yellow{background:var(--yell);color:#92400e;}
.hbadge-red{background:var(--redl);color:var(--red);}
.hbadge-blue{background:var(--blul);color:var(--blu);}
.hbadge-grey{background:var(--sur3);color:var(--tx3);}

/* ── BUTTONS ── */
.hbtn{padding:8px 14px;border-radius:var(--rsm);border:1.5px solid var(--bd);background:#fff;color:var(--tx2);font-size:12px;font-weight:700;cursor:pointer;transition:all .16s ease;display:inline-flex;align-items:center;gap:5px;font-family:'Poppins','Nunito',sans-serif;text-decoration:none;box-shadow:0 6px 14px rgba(36,59,83,.04);}
.hbtn:hover{border-color:var(--acc);color:var(--accd);transform:translateY(-1px);box-shadow:0 10px 20px rgba(36,59,83,.08);}
.hbtn-primary{background:var(--acc);border-color:var(--acc);color:#fff;box-shadow:0 10px 20px rgba(79,184,211,.20);}
.hbtn-primary:hover{background:#3AAAC6;border-color:#3AAAC6;color:#fff;}
.hbtn-danger{background:var(--redl);border-color:var(--red);color:var(--red);}
.hbtn-danger:hover{background:var(--red);color:#fff;}
.hbtn-sm{padding:4px 9px;font-size:11px;}
.hbtn-xs{padding:2px 7px;font-size:10px;}
.hbtn-full{width:100%;justify-content:center;}

/* ── LOADING ── */
.hloading{display:flex;align-items:center;justify-content:center;height:200px;gap:10px;color:var(--tx3);font-size:14px;}
.hspinner{width:18px;height:18px;border:2px solid var(--bd);border-top-color:var(--acc);border-radius:50%;animation:spin .7s linear infinite;}
@keyframes spin{to{transform:rotate(360deg)}}

/* ── TOAST ── */
.htoast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);padding:10px 18px;border-radius:14px;font-size:13px;font-weight:700;box-shadow:var(--shlg);z-index:999999;font-family:'Poppins','Nunito',sans-serif;transition:opacity .4s,transform .4s;white-space:nowrap;}
.htoast.hout{opacity:0;transform:translateX(-50%) translateY(8px);}
.ht-ok{background:#247E94;color:#fff;}
.ht-err{background:var(--red);color:#fff;}
.ht-info{background:var(--acc);color:#fff;}

/* ── WALK-IN CUSTOMER ── */
.hwalkin-box{padding:4px 0;}
.hwalkin-desc{font-size:12px;color:var(--tx3);background:var(--blul);border:1px solid var(--blu);border-radius:var(--rsm);padding:9px 12px;margin-bottom:14px;line-height:1.5;}

/* ── PIN LOGIN ── */
.hpin-ov{position:fixed;inset:0;background:linear-gradient(135deg,#4FB8D3 0%,#84AEEF 100%);display:flex;align-items:center;justify-content:center;z-index:9999999;}
.hpin-box{background:rgba(255,255,255,.18);border:1.5px solid rgba(255,255,255,.38);border-radius:20px;padding:32px 36px;text-align:center;min-width:320px;backdrop-filter:blur(12px);box-shadow:0 24px 60px rgba(36,59,83,.18);}
.hpin-logo{max-height:60px;max-width:180px;display:block;margin:0 auto 14px;border-radius:8px;}
.hpin-title{font-size:20px;font-weight:800;color:#fff;margin-bottom:4px;}
.hpin-sub{font-size:12px;color:rgba(255,255,255,.5);margin-bottom:20px;}
.hpin-display{font-size:28px;letter-spacing:12px;font-weight:700;color:#fff;background:rgba(36,59,83,.18);border-radius:12px;padding:10px 20px;min-height:54px;margin-bottom:16px;font-family:monospace;}
.hpin-numpad{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-bottom:12px;}
.hpin-btn{padding:14px;border-radius:12px;background:rgba(255,255,255,.22);border:1.5px solid rgba(255,255,255,.34);color:#fff;font-size:18px;font-weight:700;cursor:pointer;transition:all .15s;font-family:'Poppins','Nunito',sans-serif;}
.hpin-btn:hover{background:rgba(255,255,255,.32);}
.hpin-ok{background:var(--acc)!important;border-color:var(--acc)!important;color:#fff!important;}
.hpin-ok:hover{background:var(--acc2)!important;}
.hpin-del{background:rgba(239,68,68,.15)!important;border-color:rgba(239,68,68,.3)!important;color:#f87171!important;}
.hpin-err{font-size:12px;color:#f87171;min-height:18px;font-weight:600;}

/* ── RECEIPT EDITOR ── */
.hreceipt-editor{padding:0;}
.hr-editor-note{font-size:11px;color:var(--tx3);background:var(--yell);border:1px solid var(--yel);border-radius:var(--rsm);padding:8px 11px;margin-bottom:12px;}
.hr-editor-actions{display:flex;gap:8px;margin-top:12px;}
.hr-logo{max-height:60px;max-width:180px;display:block;margin:0 auto 8px;}

/* ── LOGO PREVIEW ── */
.hops-summary{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));padding-bottom:4px;}
.hops-card{position:relative;overflow:hidden;min-height:96px;}
.hops-card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}
.hops-card-icon{width:34px;height:34px;border-radius:12px;background:rgba(255,255,255,.72);color:var(--accd);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 18px rgba(36,59,83,.06);}
.hops-quick,.hops-chips{display:flex;gap:8px;flex-wrap:wrap;padding:10px 20px 0;}
.hops-pill,.hops-chip{border:1.5px solid var(--bd);background:#fff;color:var(--tx3);border-radius:999px;padding:7px 13px;font-size:11px;font-weight:800;cursor:pointer;transition:all .16s ease;box-shadow:0 6px 14px rgba(36,59,83,.04);}
.hops-pill:hover,.hops-chip:hover{border-color:var(--acc);color:var(--accd);transform:translateY(-1px);}
.hops-pill.active{background:var(--acc);border-color:var(--acc);color:#fff;box-shadow:0 10px 20px rgba(79,184,211,.2);}
.hops-chip{background:var(--ice);color:var(--accd);border-color:var(--bd2);}
.hops-panel{margin:10px 20px 0;padding:14px!important;background:#fff;border:1.5px solid var(--bd);border-radius:16px;box-shadow:var(--sh);display:grid!important;grid-template-columns:minmax(260px,2fr) repeat(auto-fit,minmax(145px,1fr));gap:10px!important;align-items:end!important;}
.hops-search{display:flex;align-items:center;gap:8px;border:1.5px solid var(--bd);border-radius:14px;background:#fff;padding:0 12px;color:var(--tx3);min-height:42px;}
.hops-search input{border:none!important;outline:none!important;background:transparent!important;box-shadow:none!important;font-family:inherit;font-size:13px;color:var(--tx);width:100%;min-width:0;}
.hops-field{display:flex;flex-direction:column;gap:4px;font-size:10px;font-weight:800;text-transform:uppercase;color:var(--tx3);letter-spacing:.4px;}
.hops-select,.hops-date{border:1.5px solid var(--bd);border-radius:12px;background:#fff;color:var(--tx);font:600 12px 'Poppins','Nunito',sans-serif;padding:9px 10px;min-height:40px;outline:none;}
.hops-select:focus,.hops-date:focus{border-color:var(--acc);box-shadow:0 0 0 4px rgba(79,184,211,.12);}
.hops-table td{padding-top:12px;padding-bottom:12px;}
.hops-table tbody tr:hover td{background:#FAFDFE;}
.hinv-table{width:100%;min-width:0;max-width:100%;table-layout:fixed;}
.hinv-table th:nth-child(1),.hinv-table td:nth-child(1){width:28%;}
.hinv-table th:nth-child(2),.hinv-table td:nth-child(2){width:10%;}
.hinv-table th:nth-child(3),.hinv-table td:nth-child(3){width:10%;white-space:nowrap;}
.hinv-table th:nth-child(4),.hinv-table td:nth-child(4){width:18%;}
.hinv-table th:nth-child(5),.hinv-table td:nth-child(5){width:8%;text-align:left;}
.hinv-table th:nth-child(6),.hinv-table td:nth-child(6){width:12%;}
.hinv-table th:nth-child(7),.hinv-table td:nth-child(7){width:14%;}
.hinv-table td{overflow:hidden;text-overflow:ellipsis;}
.hinv-prod{display:flex;align-items:center;gap:10px;min-width:0;}
.hinv-prod img,.hinv-thumb-empty{width:38px;height:38px;border-radius:10px;background:var(--ice);object-fit:contain;display:flex;align-items:center;justify-content:center;color:var(--tx3);border:1px solid var(--bd);padding:3px;}
.hinv-name{font-weight:800;color:var(--tx);text-decoration:none;line-height:1.25;}
.hinv-name:hover{color:var(--accd);text-decoration:underline;}
.hinv-copy{border:1px solid var(--bd);background:#fff;border-radius:999px;padding:4px 8px;font-size:11px;font-weight:800;color:var(--tx2);cursor:pointer;}
.hinv-copy:hover{border-color:var(--acc);color:var(--accd);}
.horder-toast{position:fixed;right:22px;top:22px;z-index:999999;display:flex;align-items:center;gap:12px;max-width:520px;background:#fff;border:1.5px solid var(--bd);border-radius:18px;padding:14px;box-shadow:0 20px 45px rgba(36,59,83,.16);color:var(--tx);animation:hslide .22s ease;}
.horder-toast-new{border-color:var(--bd2);background:linear-gradient(135deg,#fff 0%,#EEF8FB 100%);}
.horder-toast-icon{width:40px;height:40px;border-radius:14px;background:var(--acc2);color:var(--accd);display:flex;align-items:center;justify-content:center;flex-shrink:0;}
.horder-toast-main{display:flex;flex-direction:column;gap:3px;min-width:190px;}
.horder-toast-main strong{font-size:13px;color:var(--tx);}
.horder-toast-main span{font-size:12px;color:var(--tx2);line-height:1.35;}
@keyframes hslide{from{transform:translateY(-8px);opacity:0}to{transform:translateY(0);opacity:1}}
@media(max-width:640px){.horder-toast{left:12px;right:12px;top:12px;max-width:none;align-items:flex-start;flex-wrap:wrap}.horder-toast-main{flex:1 1 220px}}
.hlogo-prev{min-height:0;}

/* ── OFFLINE BANNER ── */
.hoffline-banner{background:#fef3c7;color:#92400e;font-size:11px;font-weight:600;padding:6px 12px;text-align:center;border-bottom:1px solid #fcd34d;}

@media print{
  /* Default print: hide POS chrome, show receipt */
  .hmodal-ov{position:static;background:none;}
  .hsb,.hpanelhead,.hr-acts,.hbtn,#wpadminbar{display:none!important;}
  .hreceipt{box-shadow:none;border:none;page-break-inside:avoid;}
}

/* ══════════════════════════════════════════════════
   MOBILE RESPONSIVE  (≤ 768px)
   ══════════════════════════════════════════════════ */
@media (max-width:768px){

  /* ── Root stays flex row but content gets bottom padding for nav ── */
  .happ{position:relative;}

  /* ── Content area: pad bottom so nav doesn't overlap ── */
  .hcontent{padding-bottom:52px !important;}

  /* ── Sidebar: fixed bottom navigation bar ── */
  .hsb{
    position:fixed !important;
    bottom:0 !important;
    left:0 !important;
    right:0 !important;
    width:100% !important;
    height:52px !important;
    flex-direction:row !important;
    padding:0 !important;
    overflow:hidden !important;
    border-top:1px solid rgba(255,255,255,.15) !important;
    z-index:9999 !important;
    box-shadow:0 -2px 12px rgba(0,0,0,.3) !important;
  }

  /* Hide logo, offline banner, cashier footer */
  .hsblogo,.hoffline-banner,.hsbfoot{display:none !important;}

  /* Nav: full width horizontal scrollable strip */
  .hsbnav{
    flex-direction:row !important;
    flex:1 !important;
    padding:0 !important;
    gap:0 !important;
    overflow-x:auto !important;
    overflow-y:hidden !important;
    scrollbar-width:none !important;
    -ms-overflow-style:none !important;
    align-items:stretch !important;
    height:52px !important;
  }
  .hsbnav::-webkit-scrollbar{display:none !important;}

  /* Each nav item */
  .hsbnav-item{
    flex-direction:column !important;
    gap:1px !important;
    padding:4px 8px !important;
    border-radius:0 !important;
    min-width:50px !important;
    flex:1 !important;
    justify-content:center !important;
    align-items:center !important;
    width:auto !important;
    height:52px !important;
    color:rgba(255,255,255,.6) !important;
  }
  .hsbnav-icon{font-size:18px !important;width:auto !important;line-height:1 !important;}
  .hsbnav-label{font-size:8px !important;font-weight:600 !important;line-height:1.2 !important;text-align:center !important;margin-top:1px !important;}
  .hsbnav-item.active{background:rgba(255,255,255,.15) !important;color:#fff !important;}
  .hsbnav-item:hover{background:rgba(255,255,255,.1) !important;}

  /* ── POS terminal: products above, cart below ── */
  .hpos{flex-direction:column !important;}
  .hpos > div:first-child{flex:1 !important;min-height:0 !important;overflow:hidden !important;}
  .hcart{
    width:100% !important;
    height:44vh !important;
    max-height:44vh !important;
    flex-shrink:0 !important;
    border-left:none !important;
    border-top:2px solid var(--bd) !important;
    box-shadow:0 -4px 16px rgba(0,0,0,.1) !important;
  }
  .hcart-items{min-height:60px !important;}

  /* ── Product grid ── */
  #hpgrid{
    grid-template-columns:repeat(auto-fill,minmax(110px,1fr)) !important;
    gap:7px !important;
    padding:8px !important;
  }

  /* ── Page headers ── */
  .hpage-head{padding:8px 12px !important;flex-wrap:wrap !important;gap:5px !important;}
  .hpage-title{font-size:14px !important;}
  .hpage-acts .hbtn{font-size:11px !important;padding:5px 8px !important;}

  /* ── Summary cards: 2 per row ── */
  .hsumcards{
    grid-template-columns:repeat(2,1fr) !important;
    padding:8px 10px 0 !important;
    gap:7px !important;
  }

  /* ── Tables: horizontal scroll ── */
  .htable-wrap{overflow-x:auto !important;padding:6px 8px !important;}
  .htbl{min-width:500px !important;}
  .htbl th,.htbl td{padding:5px 7px !important;font-size:11px !important;}
  .horders-filters{padding:8px 10px 0 !important;gap:6px !important;}
  .horders-filters input[type="text"]{flex:1 1 100% !important;width:100% !important;}
  .horders-filters select,.horders-filters input[type="date"],.horders-filters button{flex:1 1 calc(50% - 6px) !important;min-width:0 !important;}
  #horders-table .htbl{min-width:760px !important;}

  /* ── Modals: slide up from bottom ── */
  .hmodal-ov{padding:0 !important;align-items:flex-end !important;}
  .hmodal,.hmodal-sm,.hmodal-md,.hmodal-lg{
    border-radius:16px 16px 0 0 !important;
    max-height:90vh !important;
    max-width:100% !important;
    width:100% !important;
  }
  .hmodal-body{padding:12px 14px !important;}

  /* ── Detail grids: single column ── */
  .hdetail-grid{grid-template-columns:1fr !important;}

  /* ── Prevent iOS zoom on input focus ── */
  .hinp,input,select,textarea{font-size:16px !important;}

  /* ── Tabs: horizontal scroll ── */
  .htabs{
    overflow-x:auto !important;
    flex-wrap:nowrap !important;
    padding:0 8px 6px !important;
    gap:3px !important;
    scrollbar-width:none !important;
  }
  .htabs::-webkit-scrollbar{display:none !important;}
  .htab{font-size:11px !important;padding:5px 10px !important;white-space:nowrap !important;}

  /* ── Forms ── */
  .hfrow{flex-direction:column !important;gap:6px !important;}
  .hfield{width:100% !important;}

  /* ── Buttons ── */
  .hbtn-sm{font-size:10px !important;padding:4px 7px !important;}
  .htbl-acts,.hr-acts{flex-wrap:wrap !important;gap:4px !important;}

  /* ── Report cards ── */
  .hrep-card{padding:10px !important;}
}

/* Responsive hardening across phones, tablets, laptops and wide desktops */
html,body,#wpwrap,#wpcontent,#wpbody,#wpbody-content,#hpos-root{max-width:100%;overflow:hidden;}
#hpos-root,.happ,.hcontent,.hpos,.hpanel,.hpage-body,.htable-wrap{min-width:0;}
.hpage-body,.htable-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;}
.htable-wrap table{min-width:max-content;}
.htable-wrap .hinv-table{width:100%!important;min-width:0!important;max-width:100%!important;table-layout:fixed!important;}
.hops-panel,.horders-filters,.hpage-acts,.hheld-head,.hheld-acts{min-width:0;}
.hops-search,.hops-field,.horders-filters input,.horders-filters select,.horders-filters button,.hinp,.hsel,.hqinp{max-width:100%;}
.hpcard,.hpcard-body,.hcart,.hcart-item-info,.hinv-prod{min-width:0;}
.hpcard-name,.hcart-item-name,.hinv-name{overflow-wrap:anywhere;word-break:normal;}
.hpcard-stock,.hpcard-price{white-space:normal;}
.hbtn,.hcatbtn,.hpay-btn,.hdisc-btn,.hqbtn,.hdelb{touch-action:manipulation;}
#cat-output{max-width:100%;overflow:auto;-webkit-overflow-scrolling:touch;}
#cat-output .catalogue{max-width:100%;}
.htable-wrap{min-height:0;}
.hinv-table-wrap{padding-top:6px;}
.htbl thead th{position:sticky;top:0;z-index:6;}
.hfilters-toggle{white-space:nowrap;justify-content:center;}

@media (min-width:1537px){
  .hcart{width:410px;}
  .hpgrid{grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:18px;}
  .hpcard-name{font-size:14px;}
  .hpage-body{padding:18px 24px;}
}

@media (max-width:1536px){
  .hsb{width:200px;}
  .hcart{width:360px;}
  .hpgrid{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:13px;}
  .hpcard-body{padding:10px 12px 13px;}
  .hops-panel{grid-template-columns:minmax(220px,2fr) repeat(auto-fit,minmax(130px,1fr));}
}

@media (max-width:1440px) and (min-width:769px){
  body,#hpos-root{font-size:13px;}
  .hsb{width:150px;}
  .hsblogo{padding:10px 10px 8px;gap:8px;}
  .hsblogoico{width:30px;height:30px;border-radius:10px;font-size:13px;}
  .hsblogoname{font-size:11px;}
  .hsbnav{padding:7px 8px;gap:1px;}
  .hsbnav-item{padding:7px 9px;gap:8px;border-radius:10px;}
  .hsbnav-label{font-size:10px;}
  .hsbnav-icon svg,.hsbnav-item svg{width:15px!important;height:15px!important;}
  .hsbfoot{padding:8px;}
  .hsbcashier{padding:7px 8px;}
  .hpage-head{padding:9px 14px;}
  .hpage-title{font-size:16px;}
  .hpage-acts{gap:5px;}
  .hbtn{padding:7px 11px;font-size:11px;border-radius:10px;}
  .hbtn-sm{padding:5px 9px;font-size:10px;}
  .hsumcards{grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;padding:8px 14px 0;}
  .hops-summary{grid-template-columns:repeat(6,minmax(104px,1fr));}
  .hscard{padding:9px 11px;border-radius:12px;min-height:64px;}
  .hscard-label{font-size:8px;margin-bottom:2px;letter-spacing:.45px;}
  .hscard-value{font-size:17px;line-height:1.15;}
  .hscard-sub{display:none;}
  .hops-card-icon{width:28px;height:28px;border-radius:9px;}
  .hops-card-icon svg{width:14px!important;height:14px!important;}
  .hinv-bulkbar{margin:8px 14px 0;padding:8px 10px;border-radius:11px;}
  .hinv-bulk-left strong{font-size:13px;}
  .hops-quick,.hops-chips{gap:6px;padding:7px 14px 0;}
  .hops-pill,.hops-chip{padding:5px 10px;font-size:10px;}
  .hops-panel{margin:8px 14px 0;padding:9px!important;gap:7px!important;grid-template-columns:minmax(240px,2fr) repeat(auto-fit,minmax(122px,1fr));border-radius:13px;}
  .hops-search{min-height:36px;padding:0 10px;border-radius:11px;}
  .hops-search input{font-size:12px;}
  .hops-field{gap:2px;font-size:8px;letter-spacing:.35px;}
  .hops-select,.hops-date{min-height:36px;padding:7px 9px;font-size:11px;border-radius:10px;}
  .htable-wrap{padding:8px 14px;min-height:260px;}
  .htbl th{padding:7px 9px;font-size:9px;}
  .htbl td{padding:7px 9px;font-size:11px;}
  .hops-table td{padding-top:8px;padding-bottom:8px;}
  .hinv-prod{min-width:190px;}
  .hinv-prod img,.hinv-thumb-empty{width:32px;height:32px;border-radius:8px;}
  .hinv-name{font-size:11px;}
  .hpage-meta{font-size:10px;}
  .hqinp{padding:4px 6px;font-size:11px;width:58px;}
}

@media (max-width:1366px) and (min-width:769px){
  .hsb{width:132px;}
  .hsblogoname{font-size:10px;}
  .hsbnav-item{padding:6px 8px;gap:7px;}
  .hsbnav-label{font-size:9.5px;}
  .hpage-head{padding:8px 12px;}
  .hsumcards{gap:6px;padding:7px 12px 0;}
  .hscard{padding:8px 10px;min-height:58px;}
  .hscard-value{font-size:16px;}
  .hinv-bulkbar{margin:7px 12px 0;padding:7px 9px;}
  .hops-quick,.hops-chips{padding:6px 12px 0;}
  .hops-panel{margin:7px 12px 0;padding:8px!important;gap:6px!important;}
  .htable-wrap{padding:7px 12px;min-height:300px;}
  .htbl th{padding:6px 8px;}
  .htbl td{padding:6px 8px;}
}

@media (max-width:1366px){
  .hsb{width:176px;}
  .hsblogo{padding:14px 12px 12px;}
  .hsbnav-item{padding:9px 10px;}
  .hsbnav-label{font-size:11px;}
  .hcart{width:340px;}
  .hpgrid{grid-template-columns:repeat(auto-fill,minmax(142px,1fr));gap:11px;padding:12px 14px;}
  .hpanelhead{padding:12px 16px 10px;}
  .hcatbar,.hsrchwrap{padding-left:14px;padding-right:14px;}
  .hcart-foot{max-height:56vh;}
}

@media (max-width:1366px) and (min-width:1025px){
  .hsb{width:132px;}
  .hsblogo{padding:9px 8px 7px;gap:7px;}
  .hsblogoico{width:28px;height:28px;}
  .hsblogoname{font-size:10px;}
  .hsbnav{padding:6px 7px;gap:1px;}
  .hsbnav-item{padding:6px 8px;gap:7px;border-radius:10px;}
  .hsbnav-label{font-size:9.5px;}
  .hpage-head{padding:8px 12px;}
  .hsumcards{gap:6px;padding:7px 12px 0;}
  .hscard{padding:8px 10px;min-height:58px;}
  .hscard-sub{display:none;}
  .hinv-bulkbar{margin:7px 12px 0;padding:7px 9px;}
  .hops-quick,.hops-chips{padding:6px 12px 0;}
  .hops-panel{margin:7px 12px 0;padding:8px!important;gap:6px!important;}
  .htable-wrap{padding:7px 12px;min-height:300px;}
  .htbl th{padding:6px 8px;font-size:9px;}
  .htbl td{padding:6px 8px;font-size:11px;}
}

@media (max-width:1024px){
  .happ{height:100dvh;width:100%;overflow:hidden;}
  .hsb{width:76px;}
  .hsblogo{justify-content:center;padding:12px 8px;}
  .hsblogoname,.hsblogo div[style],.hsbcinfo,.hsbnav-label{display:none!important;}
  .hsblogoico{width:38px;height:38px;}
  .hsbnav{align-items:center;padding:8px 7px;gap:5px;}
  .hsbnav-item{justify-content:center;padding:11px 8px;}
  .hcontent{min-width:0;}
  .hpos{flex-direction:column;}
  .hpanel{min-height:0;}
  .hcart{width:100%;max-height:46vh;border-left:none;border-top:1px solid var(--bd);box-shadow:0 -10px 26px rgba(36,59,83,.08);}
  .hcart-items{max-height:22vh;}
  .hcart-foot{max-height:28vh;}
  .hpgrid{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));}
  .hsumcards{grid-template-columns:repeat(2,minmax(0,1fr));}
  .hrep-grid,.hdetail-grid{grid-template-columns:1fr;}
  .hops-panel,.horders-filters{grid-template-columns:repeat(2,minmax(0,1fr))!important;}
  .horders-filters input[type="text"],.hops-search{grid-column:1/-1;}
  #horders-table .htbl{min-width:900px;}
}

@media (max-width:768px){
  .happ{width:100%;height:100dvh;}
  .hcontent{width:100%;min-width:0;}
  .hpanelhead{padding:10px 12px;gap:8px;flex-wrap:wrap;}
  .hpaneltitle{font-size:16px;}
  .hsrchwrap,.hcatbar{padding-left:10px!important;padding-right:10px!important;}
  .hcatbtn{min-height:38px;padding:8px 13px;}
  #hpgrid,.hpgrid{grid-template-columns:repeat(2,minmax(0,1fr))!important;grid-auto-rows:auto!important;gap:8px!important;padding:8px!important;}
  .hpcard{border-radius:12px;}
  .hpcard-body{padding:9px;}
  .hpcard-name{font-size:12px;line-height:1.3;}
  .hpcard-price{font-size:13px;}
  .hpcard-add{opacity:1;width:30px;height:30px;}
  .hcart{height:auto!important;max-height:none!important;}
  .hcart-items{max-height:32vh;min-height:72px;}
  .hcart-foot{max-height:none;}
  .hcart-item{align-items:flex-start;flex-wrap:wrap;}
  .hcart-item-info{flex:1 1 150px;}
  .hcart-item-total{min-width:auto;margin-left:auto;}
  .hpage-head{align-items:flex-start!important;}
  .hpage-acts{width:100%;overflow-x:auto;flex-wrap:nowrap!important;padding-bottom:2px;}
  .hpage-acts .hbtn{min-height:38px;white-space:nowrap;}
  .hpage-body{padding:10px!important;}
  .hops-panel,.horders-filters{margin:8px 10px 0!important;padding:10px!important;display:grid!important;grid-template-columns:1fr!important;}
  .hops-search,.hops-field,.horders-filters input,.horders-filters select,.horders-filters button{width:100%!important;min-width:0!important;grid-column:auto!important;}
  .hinv-bulkbar{position:sticky;top:0;z-index:12;margin:8px 10px!important;}
  .hinv-bulk-left,.hinv-bulk-actions{width:100%;}
  .hinv-bulk-actions .hbtn{flex:1 1 150px;justify-content:center;min-height:40px;}
  .hmodal-body{max-width:100%;overflow-x:auto;}
  #cat-output{padding:0!important;}
  #cat-output .catalogue{width:210mm;transform:scale(.72);transform-origin:top left;margin:0;}
}

@media (max-width:430px){
  .hsbnav-item{min-width:56px!important;flex:0 0 56px!important;}
  .hpanelhead{padding:9px 10px;}
  .hpanelmeta{font-size:11px;}
  #hpgrid,.hpgrid{grid-template-columns:repeat(2,minmax(0,1fr))!important;}
  .hpcard-name{font-size:11px;}
  .hpcard-var,.hpcard-stock{font-size:9px;}
  .hcart-head,.hcart-cust,.hcart-foot,.hship-row,.hdisc-row,.htotals,.hpay-section,.hnote-row,.hstatus-row,.hactions{padding-left:10px!important;padding-right:10px!important;}
  .hpay-btn{min-width:64px;min-height:44px;}
  .hbtn{min-height:40px;padding:8px 10px;font-size:12px;}
  .htbl th,.htbl td{font-size:10px!important;padding:6px!important;}
  .hsumcards{grid-template-columns:1fr!important;}
  #cat-output .catalogue{transform:scale(.55);}
}

@media (max-width:390px){
  #hpgrid,.hpgrid{grid-template-columns:1fr!important;}
  .hcart-item-img{width:30px;height:30px;}
  .hcart-item-qty{margin-left:42px;}
  .hcart-item-total{font-size:10px;}
  .hpay-grid{gap:5px;}
  .hpay-btn{flex:1 1 calc(50% - 5px);}
  #cat-output .catalogue{transform:scale(.5);}
}

@media (max-width:360px){
  .hpage-title,.hpaneltitle{font-size:15px!important;}
  .hbtn,.hcatbtn{font-size:11px;}
  .hpcard-body{padding:8px;}
  .hcart-title{font-size:13px;}
  .hcart-ref{font-size:10px;}
  #cat-output .catalogue{transform:scale(.46);}
}

/* ── CATALOGUE PRINT: only fires when body has .hpos-cat-print ── */
/* Final inventory table fit overrides after all responsive rules */
.hinv-page .hinv-table-wrap{overflow-x:auto!important;overflow-y:auto!important;padding:8px 10px 14px!important;max-width:100%!important;}
.hinv-page .hinv-table{width:100%!important;min-width:0!important;max-width:100%!important;table-layout:fixed!important;}
.hinv-page .hinv-table th:nth-child(1),.hinv-page .hinv-table td:nth-child(1){width:28%!important;}
.hinv-page .hinv-table th:nth-child(2),.hinv-page .hinv-table td:nth-child(2){width:10%!important;}
.hinv-page .hinv-table th:nth-child(3),.hinv-page .hinv-table td:nth-child(3){width:10%!important;white-space:nowrap;}
.hinv-page .hinv-table th:nth-child(4),.hinv-page .hinv-table td:nth-child(4){width:18%!important;}
.hinv-page .hinv-table th:nth-child(5),.hinv-page .hinv-table td:nth-child(5){width:8%!important;text-align:left;}
.hinv-page .hinv-table th:nth-child(6),.hinv-page .hinv-table td:nth-child(6){width:12%!important;}
.hinv-page .hinv-table th:nth-child(7),.hinv-page .hinv-table td:nth-child(7){width:14%!important;overflow:visible!important;}
.hinv-page .hinv-table th,.hinv-page .hinv-table td{box-sizing:border-box;padding:8px 6px!important;min-width:0;overflow:hidden;text-overflow:ellipsis;}
.hinv-page .hinv-table th{white-space:normal;}
.hinv-page .hinv-table td:nth-child(2),.hinv-page .hinv-table td:nth-child(4),.hinv-page .hinv-table td:nth-child(6){white-space:normal;overflow-wrap:anywhere;}
.hinv-page .hinv-prod{min-width:0!important;max-width:100%;}
.hinv-page .hinv-prod>div{min-width:0!important;max-width:100%;}
.hinv-page .hinv-name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.hinv-setqty-control{display:grid;grid-template-columns:minmax(64px,76px) minmax(0,1fr);align-items:center;gap:5px;width:100%;max-width:100%;min-width:0;}
.hinv-setqty-control .hinv-qty-input{width:100%!important;min-width:0!important;max-width:76px;box-sizing:border-box;}
.hinv-setqty-control .hinv-row-state{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hinv-setqty-control .hinv-error-msg{grid-column:1/-1;min-width:0;}
@media (max-width:1024px){
  .hinv-page .hinv-table-wrap{overflow-x:auto!important;}
  .hinv-page .hinv-table{min-width:740px!important;}
}
@media (max-width:768px){
  .hinv-page .hinv-table{min-width:740px!important;}
  .hinv-setqty-control{grid-template-columns:76px minmax(0,1fr);}
}

/* Hard inventory table sizing: Product uses remaining width, operational columns stay visible. */
.hinv-page .hinv-table-wrap{width:100%!important;max-width:100%!important;overflow-x:auto!important;overflow-y:auto!important;box-sizing:border-box!important;}
.hinv-page .hinv-table{width:100%!important;min-width:960px!important;max-width:none!important;table-layout:fixed!important;}
.hinv-page .hinv-table col.hinv-col-product{width:auto;}
.hinv-page .hinv-table col.hinv-col-variant{width:96px;}
.hinv-page .hinv-table col.hinv-col-price{width:96px;}
.hinv-page .hinv-table col.hinv-col-category{width:150px;}
.hinv-page .hinv-table col.hinv-col-quantity{width:88px;}
.hinv-page .hinv-table col.hinv-col-updated{width:122px;}
.hinv-page .hinv-table col.hinv-col-setqty{width:160px;}
.hinv-page .hinv-table th,.hinv-page .hinv-table td{box-sizing:border-box!important;padding:8px 6px!important;min-width:0!important;}
.hinv-page .hinv-table th:nth-child(7),.hinv-page .hinv-table td:nth-child(7){overflow:visible!important;}
.hinv-page .hinv-table td:nth-child(5){text-align:left!important;}
.hinv-page .hinv-name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.hinv-page .hinv-setqty-control{display:grid!important;grid-template-columns:76px minmax(0,1fr)!important;align-items:center!important;gap:5px!important;width:100%!important;max-width:100%!important;min-width:0!important;}
.hinv-page .hinv-setqty-control .hinv-qty-input{display:block!important;width:76px!important;min-width:0!important;max-width:76px!important;box-sizing:border-box!important;}
.hinv-page .hinv-setqty-control .hinv-row-state{min-width:0!important;max-width:100%!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;}
@media (max-width:1024px){
  .hinv-page .hinv-table{min-width:820px!important;}
  .hinv-page .hinv-table col.hinv-col-variant{width:88px;}
  .hinv-page .hinv-table col.hinv-col-price{width:88px;}
  .hinv-page .hinv-table col.hinv-col-category{width:120px;}
  .hinv-page .hinv-table col.hinv-col-quantity{width:82px;}
  .hinv-page .hinv-table col.hinv-col-updated{width:110px;}
  .hinv-page .hinv-table col.hinv-col-setqty{width:150px;}
}

@media print{
  body.hpos-cat-print *{visibility:hidden;}
  body.hpos-cat-print #cat-output,
  body.hpos-cat-print #cat-output *{visibility:visible;}
  body.hpos-cat-print #cat-output{
    position:fixed;top:0;left:0;width:100%;
    overflow:visible;background:#fff;
  }
  body.hpos-cat-print #cat-output .catalogue{
    width:100%!important;
    box-shadow:none!important;
    margin:0!important;
  }
  body.hpos-cat-print #cat-output .gen-sidebar,
  body.hpos-cat-print #cat-output .gen-preview .preview-label{display:none!important;}
  @page{ size:A4 portrait; margin:0; }
}
`;
  D.head.appendChild(s);
}

// ── CATALOGUE CSS ─────────────────────────────────────────────────
function injectCatalogueCSS(){
  // No Google Fonts - use system serif/sans that work reliably in WP admin
  var s=D.createElement('style');
  s.id='hpos-cat-css';
  s.textContent=`
/* ── ALL CATALOGUE STYLES scoped to #cat-output to beat WP admin CSS ── */
/* System fonts: Georgia = elegant serif, system-ui = clean sans */

#cat-output *{box-sizing:border-box;}

/* ── DOCUMENT ROOT ── */
#cat-output .catalogue{
  width:760px;margin:0 auto;background:#fff;
  font-family:system-ui,-apple-system,'Segoe UI',sans-serif;
  font-size:13px;color:#1a1a1a;
  box-shadow:0 16px 60px rgba(0,0,0,.22);
}

/* ════════════════════
   COVER — LIGHT CREAM
════════════════════ */
#cat-output .cat-cover{
  width:100%;height:980px;
  position:relative;overflow:hidden;
  background:#F2EFEA;
  display:flex;flex-direction:column;
}
#cat-output .cat-cover-bg{
  position:absolute;inset:0;
  background:
    radial-gradient(ellipse 100% 60% at 100% 0%,rgba(107,143,113,.12) 0%,transparent 55%),
    radial-gradient(ellipse 70% 80% at 0% 100%,rgba(196,151,58,.09) 0%,transparent 60%);
}
#cat-output .cat-cover-grid{
  position:absolute;inset:0;opacity:.35;
  background-image:linear-gradient(rgba(0,0,0,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.06) 1px,transparent 1px);
  background-size:36px 36px;
}
#cat-output .cat-cover-bar{
  position:absolute;top:0;bottom:0;left:0;width:5px;
  background:linear-gradient(180deg,#6B8F71 0%,#C4973A 50%,#6B8F71 100%);
}
/* Right panel */
#cat-output .cat-cover-right{
  position:absolute;right:0;top:0;bottom:0;width:200px;
  background:rgba(255,255,255,.4);
  border-left:1px solid rgba(0,0,0,.08);
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;
}
#cat-output .cat-cover-right-item{
  text-align:center;font-size:8px;letter-spacing:2px;text-transform:uppercase;color:rgba(0,0,0,.3);
}
#cat-output .cat-cover-right-item strong{
  display:block;font-family:Georgia,'Times New Roman',serif;
  font-size:11px;font-weight:400;font-style:italic;
  color:rgba(0,0,0,.55);letter-spacing:0;text-transform:none;margin-bottom:3px;
}
#cat-output .cat-cover-divider{width:18px;height:1px;background:rgba(0,0,0,.1);}
/* Top pills */
#cat-output .cat-cover-top{
  position:relative;z-index:2;
  display:flex;justify-content:space-between;align-items:center;
  padding:32px 44px 0 56px;
}
#cat-output .cat-cover-pill{
  font-size:8px;font-weight:700;letter-spacing:3px;text-transform:uppercase;
  border:1px solid rgba(0,0,0,.18);color:rgba(0,0,0,.45);
  padding:5px 14px;border-radius:20px;background:rgba(255,255,255,.55);
  font-family:system-ui,sans-serif;
}
#cat-output .cat-cover-pill.ws{border-color:rgba(196,151,58,.55);color:#7a5010;background:rgba(196,151,58,.1);}
/* Body */
#cat-output .cat-cover-body{
  position:relative;z-index:2;flex:1;
  display:flex;flex-direction:column;justify-content:center;
  padding:0 216px 0 56px;
}
#cat-output .cat-cover-logo-ring{
  width:72px;height:72px;border-radius:14px;
  border:1px solid rgba(0,0,0,.12);background:rgba(255,255,255,.7);
  display:flex;align-items:center;justify-content:center;
  margin-bottom:30px;overflow:hidden;
}
#cat-output .cat-cover-logo-ring img{width:100%;height:100%;object-fit:contain;}
#cat-output .cat-cover-logo-ph{
  font-size:20px;font-weight:800;color:rgba(0,0,0,.28);
  font-family:Georgia,serif;letter-spacing:-1px;
}
#cat-output .cat-cover-eyebrow{
  font-size:9px;font-weight:700;letter-spacing:4px;text-transform:uppercase;
  color:#6B8F71;margin-bottom:12px;font-family:system-ui,sans-serif;
}
#cat-output .cat-cover-h1{
  font-family:Georgia,'Times New Roman',serif;
  font-size:58px;font-weight:700;
  color:#111;line-height:1.0;letter-spacing:-1.5px;margin-bottom:5px;
}
#cat-output .cat-cover-h1 em{font-style:italic;color:#C4973A;}
#cat-output .cat-cover-h2{
  font-family:Georgia,serif;font-size:21px;font-weight:400;font-style:italic;
  color:rgba(0,0,0,.38);margin-bottom:24px;
}
#cat-output .cat-cover-rule{
  width:44px;height:2px;margin-bottom:20px;
  background:linear-gradient(90deg,#6B8F71,#C4973A);border-radius:1px;
}
#cat-output .cat-cover-tagline{
  font-family:Georgia,serif;font-style:italic;font-size:16px;
  color:rgba(0,0,0,.45);margin-bottom:20px;
}
#cat-output .cat-cover-ws-box{
  display:inline-block;border-left:3px solid #C4973A;
  padding:10px 18px;background:rgba(196,151,58,.08);border-radius:0 8px 8px 0;
  font-size:11px;color:rgba(0,0,0,.6);line-height:1.8;
}
#cat-output .cat-cover-ws-box strong{color:#7a5010;}
#cat-output .cat-cover-vat-note{font-size:11px;font-style:italic;color:rgba(0,0,0,.38);}
/* Cover footer */
#cat-output .cat-cover-foot{
  position:relative;z-index:2;
  display:flex;justify-content:space-between;align-items:flex-end;
  padding:0 48px 30px 56px;
}
#cat-output .cat-cover-foot-left{font-size:10px;color:rgba(0,0,0,.42);line-height:1.9;}
#cat-output .cat-cover-foot-left strong{color:rgba(0,0,0,.7);font-weight:600;}
#cat-output .cat-cover-foot-web{font-family:Georgia,serif;font-style:italic;font-size:13px;color:#6B8F71;}

/* ══ WS BANNER ══ */
#cat-output .cat-ws-banner{
  background:#fffbeb;border-top:3px solid #C4973A;
  padding:11px 36px;display:flex;align-items:center;
}
#cat-output .cat-ws-term{
  display:flex;align-items:center;gap:7px;
  font-size:9px;font-weight:700;color:#78350f;letter-spacing:.5px;text-transform:uppercase;padding-right:18px;
}
#cat-output .cat-ws-term-dot{width:4px;height:4px;border-radius:50%;background:#C4973A;flex-shrink:0;}
#cat-output .cat-ws-sep{width:1px;height:22px;background:#fde68a;margin-right:18px;flex-shrink:0;}

/* ══ SECTION ══ */
#cat-output .cat-section{break-inside:auto;page-break-inside:auto;}
#cat-output .cat-sec-header{display:flex;align-items:center;padding:22px 36px 0;}
#cat-output .cat-sec-accent{
  width:4px;border-radius:2px;
  background:linear-gradient(180deg,#6B8F71,#A8C4AC);
  margin-right:14px;align-self:stretch;min-height:32px;
}
#cat-output .cat-sec-accent.ws{background:linear-gradient(180deg,#C4973A,#E5C878);}
#cat-output .cat-sec-name{
  font-family:Georgia,serif;font-size:24px;font-weight:700;
  color:#111;letter-spacing:-.3px;flex:1;
}
#cat-output .cat-sec-count{
  font-size:8px;font-weight:700;letter-spacing:2.5px;text-transform:uppercase;
  color:#9ca3af;border:1px solid #e5e7eb;padding:3px 10px;border-radius:10px;
}
#cat-output .cat-sec-rule{
  height:1px;background:linear-gradient(90deg,#e5e7eb,transparent);
  margin:10px 36px 0;
}

/* ══ 3-COL PRODUCT GRID ══ */
#cat-output .cat-grid{
  display:grid;grid-template-columns:repeat(3,1fr);
  gap:0;border-top:1px solid #f0f0f0;margin:14px 0 0;
}
#cat-output .cat-card{
  display:flex;flex-direction:column;
  border-right:1px solid #f0f0f0;border-bottom:1px solid #f0f0f0;
  background:#fff;position:relative;
  break-inside:avoid;page-break-inside:avoid;
}
#cat-output .cat-card:nth-child(3n){border-right:none;}
/* Accent line top of card */
#cat-output .cat-card-catline{height:3px;background:linear-gradient(90deg,#6B8F71,rgba(107,143,113,0));}
#cat-output .cat-card-catline.ws{background:linear-gradient(90deg,#C4973A,rgba(196,151,58,0));}
/* Image square */
#cat-output .cat-card-img{
  aspect-ratio:1/1;overflow:hidden;
  position:relative;background:#f5f5f5;
  display:flex;align-items:center;justify-content:center;
}
#cat-output .cat-card-img img{width:100%;height:100%;object-fit:cover;display:block;}
#cat-output .cat-card-img-ph{
  width:100%;height:100%;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;
  background:linear-gradient(135deg,#f6f7f6,#eff1ef);
}
#cat-output .cat-card-img-ph-icon{
  width:38px;height:38px;border-radius:8px;background:#e4e8e4;
  display:flex;align-items:center;justify-content:center;
  font-size:11px;font-weight:700;color:#999;font-family:system-ui,sans-serif;
}
#cat-output .cat-card-img-ph-txt{font-size:8px;letter-spacing:1.5px;text-transform:uppercase;color:#c4ccc4;font-weight:600;}
/* Stock badges */
#cat-output .cat-stock{
  position:absolute;top:8px;left:8px;
  font-size:7px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;padding:3px 8px;border-radius:4px;
}
#cat-output .cat-stock-in{background:rgba(34,197,94,.12);color:#166534;border:1px solid rgba(34,197,94,.22);}
#cat-output .cat-stock-low{background:rgba(245,158,11,.12);color:#92400e;border:1px solid rgba(245,158,11,.22);}
#cat-output .cat-stock-out{background:rgba(239,68,68,.09);color:#b91c1c;border:1px solid rgba(239,68,68,.2);}
#cat-output .cat-moq{
  position:absolute;top:8px;right:8px;
  background:rgba(15,26,19,.72);color:rgba(255,255,255,.9);
  font-size:7px;font-weight:700;padding:3px 8px;border-radius:4px;
}
/* Card body */
#cat-output .cat-card-body{padding:12px 14px 14px;flex:1;display:flex;flex-direction:column;}
#cat-output .cat-card-name{
  font-family:Georgia,serif;font-size:13px;font-weight:700;
  color:#111;line-height:1.25;margin-bottom:4px;
}
#cat-output .cat-card-desc{
  font-size:10px;color:#6b7280;line-height:1.5;flex:1;margin-bottom:8px;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
}
#cat-output .cat-suggest{
  font-size:9px;font-weight:600;color:#4A6B50;
  background:#f0fdf4;border-radius:4px;padding:3px 8px;margin-bottom:8px;
  border:1px solid #dcfce7;
}
#cat-output .cat-suggest.ws{color:#92400e;background:#fffbeb;border-color:#fef3c7;}

/* ── Simple product price ── */
#cat-output .cat-price-row{
  display:flex;border-top:1px solid #f0f0f0;padding-top:9px;margin-top:auto;
}
#cat-output .cat-price{
  font-family:Georgia,serif;font-size:18px;font-weight:700;color:#111;line-height:1;
}
#cat-output .cat-price.ws{color:#C4973A;}
#cat-output .cat-price-note{font-size:8px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:#9ca3af;margin-top:2px;}
#cat-output .cat-price-exvat{font-size:8px;color:#b0b7c0;margin-top:1px;}
#cat-output .cat-sku{font-size:8px;color:#d1d5db;margin-top:3px;}

/* ── Variation price table ── */
#cat-output .cat-var-table{margin-top:auto;border-top:1px solid #f0f0f0;padding-top:6px;}
#cat-output .cat-vr{
  display:flex;justify-content:space-between;align-items:center;
  padding:4px 0;border-bottom:1px solid #fafafa;
}
#cat-output .cat-vr:last-child{border-bottom:none;}
#cat-output .cat-vr-oos{opacity:.4;}
#cat-output .cat-vr-name{font-size:10px;font-weight:600;color:#374151;}
#cat-output .cat-vr-price-wrap{text-align:right;}
#cat-output .cat-vr-price{font-family:Georgia,serif;font-size:13px;font-weight:700;color:#111;line-height:1;}
#cat-output .cat-vr-price.ws{color:#C4973A;}
#cat-output .cat-vr-exvat{font-size:8px;color:#b0b7c0;margin-top:1px;}

/* ══ PAGE FOOTER ══ */
#cat-output .cat-page-foot{
  display:flex;align-items:center;justify-content:space-between;
  padding:10px 36px 12px;border-top:1px solid #f0f0f0;background:#fafafa;
}
#cat-output .cat-foot-brand{display:flex;align-items:center;gap:9px;}
#cat-output .cat-foot-logo{width:20px;height:20px;object-fit:contain;border-radius:3px;}
#cat-output .cat-foot-logo-ph{
  width:20px;height:20px;border-radius:4px;background:#e4e8e4;
  display:inline-flex;align-items:center;justify-content:center;
  font-size:8px;font-weight:700;color:#999;font-family:Georgia,serif;
}
#cat-output .cat-foot-info{font-size:9px;color:#9ca3af;line-height:1.7;}
#cat-output .cat-foot-info strong{color:#374151;font-weight:600;font-size:9px;}
#cat-output .cat-foot-tag{font-family:Georgia,serif;font-style:italic;font-size:10px;color:#c4ccc4;}
#cat-output .cat-foot-pg{font-size:9px;font-weight:600;color:#d1d5db;text-align:right;}
#cat-output .cat-foot-pg span{color:#9ca3af;}

/* Premium black/white pricelist redesign */
#cat-output .cat-cover{background:#fff var(--cat-cover-image) center/cover no-repeat;color:#111;border-radius:0;position:relative;overflow:hidden;}
#cat-output .cat-cover:before,#cat-output .cat-contact:before{content:"";position:absolute;inset:0;background:rgba(255,255,255,.74);z-index:0;}
#cat-output .cat-cover:after,#cat-output .cat-contact:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.86),rgba(255,255,255,.62) 48%,rgba(255,255,255,.88));z-index:0;}
#cat-output .cat-cover>*{position:relative;z-index:1;}
#cat-output .cat-cover-bg,#cat-output .cat-cover-grid,#cat-output .cat-cover-right,#cat-output .cat-cover-eyebrow,#cat-output .cat-cover-tagline{display:none!important;}
#cat-output .cat-cover-bar{background:#111;width:8px;}
#cat-output .cat-cover-top{padding:32px 48px 0 66px;}
#cat-output .cat-cover-pill,#cat-output .cat-cover-pill.ws{border-color:#111;color:#111;background:rgba(255,255,255,.72);border-radius:0;letter-spacing:2px;}
#cat-output .cat-cover-body{padding:0 66px;align-items:center;text-align:center;}
#cat-output .cat-cover-logo-ring{width:190px;height:190px;border-radius:0;border:none;background:transparent;margin-bottom:30px;box-shadow:none;}
#cat-output .cat-cover-logo-ring img{width:100%;height:100%;object-fit:contain;}
#cat-output .cat-cover-h1{font-family:Georgia,'Times New Roman',serif;font-size:50px;line-height:1.08;letter-spacing:.4px;text-transform:uppercase;color:#111;text-shadow:0 1px 18px rgba(255,255,255,.9);}
#cat-output .cat-cover-h1 em{color:#111;font-style:normal;font-weight:400;letter-spacing:6px;font-size:32px;}
#cat-output .cat-cover-h2{display:none;}
#cat-output .cat-cover-rule{background:#111;width:70px;height:1px;margin:24px auto;}
#cat-output .cat-cover-vat-note,#cat-output .cat-cover-ws-box{border:none;background:#f5f5f5;color:#333;border-radius:0;padding:12px 18px;font-size:11px;}
#cat-output .cat-cover-foot{padding:0 48px 38px 66px;border-top:1px solid rgba(0,0,0,.18);align-items:flex-start;}
#cat-output .cat-cover-foot-left{color:#333;font-size:10px;max-width:470px;}
#cat-output .cat-cover-foot-web{color:#111;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-style:normal;font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:2px;}
#cat-output .cat-toc,#cat-output .cat-contact{min-height:980px;padding:70px;background:#fff;}
#cat-output .cat-toc{page-break-after:always;break-after:page;}
#cat-output .cat-toc-kicker,#cat-output .cat-contact-kicker{font-size:10px;letter-spacing:4px;text-transform:uppercase;color:#777;margin-bottom:18px;}
#cat-output .cat-toc-title,#cat-output .cat-contact-title{font-family:Georgia,'Times New Roman',serif;font-size:42px;font-weight:400;color:#111;margin-bottom:34px;}
#cat-output .cat-toc-row{display:grid;grid-template-columns:1fr auto;gap:18px;border-bottom:1px solid #e5e5e5;padding:14px 0;font-size:13px;color:#111;}
#cat-output .cat-toc-row span:last-child{font-weight:700;color:#555;}
#cat-output .cat-contact{background:#fff var(--cat-cover-image) center/cover no-repeat;position:relative;overflow:hidden;page-break-before:always;break-before:page;min-height:980px;}
#cat-output .cat-contact>*{position:relative;z-index:1;}
#cat-output .cat-contact-logo{width:150px;height:150px;margin:0 0 28px;display:flex;align-items:center;justify-content:center;}
#cat-output .cat-contact-logo img{width:100%;height:100%;object-fit:contain;}
#cat-output .cat-contact-logo span{font-family:Georgia,serif;font-size:42px;color:#111;}
#cat-output .cat-contact-grid{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin-top:36px;background:rgba(255,255,255,.68);padding:26px;border-top:1px solid rgba(0,0,0,.12);}
#cat-output .cat-contact-card{border-top:1px solid #111;padding-top:14px;}
#cat-output .cat-contact-card span{display:block;font-size:9px;letter-spacing:2px;text-transform:uppercase;color:#777;margin-bottom:8px;}
#cat-output .cat-contact-card strong{font-size:14px;font-weight:500;color:#111;line-height:1.6;}
#cat-output .cat-ws-banner{display:none;}
#cat-output .cat-section{background:#fff;padding-bottom:10px;break-inside:auto;page-break-inside:auto;}
#cat-output .cat-section + .cat-section{padding-top:12px;}
#cat-output .cat-sec-header{padding:24px 28px 0;}
#cat-output .cat-sec-accent,#cat-output .cat-sec-accent.ws{background:#111;width:1px;}
#cat-output .cat-sec-name{font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:400;color:#111;}
#cat-output .cat-sec-count{border-color:#ddd;color:#555;border-radius:0;background:#fff;}
#cat-output .cat-sec-rule{background:#111;margin:10px 28px 0;}
#cat-output .cat-grid{grid-template-columns:repeat(3,1fr);gap:12px;border-top:none;margin:14px 28px 0;}
#cat-output .cat-card{border:1px solid #e6e6e6;background:#fff;box-shadow:none;}
#cat-output .cat-card:nth-child(3n){border-right:1px solid #e6e6e6;}
#cat-output .cat-card-catline,#cat-output .cat-card-catline.ws{background:#111;height:1px;}
#cat-output .cat-card-img{background:#f4f4f4;aspect-ratio:1.16/1;}
#cat-output .cat-stock,#cat-output .cat-moq{border-radius:0;}
#cat-output .cat-stock-in{background:#e8f5ec;color:#166534;border:1px solid #8fd0a3;}
#cat-output .cat-stock-low{background:#fff3df;color:#92400e;border:1px solid #f3bf6b;}
#cat-output .cat-stock-out{background:#fdecec;color:#b91c1c;border:1px solid #ef9a9a;}
#cat-output .cat-moq{background:#fff;color:#111;border:1px solid #111;}
#cat-output .cat-card-body{padding:10px 11px 12px;}
#cat-output .cat-card-name{font-size:12.5px;font-weight:500;line-height:1.25;margin-bottom:4px;}
#cat-output .cat-card-desc{font-size:8.5px;color:#555;-webkit-line-clamp:2;line-height:1.45;margin:5px 0 7px;}
#cat-output .cat-suggest,#cat-output .cat-suggest.ws{background:#f5f5f5;color:#333;border-color:#e0e0e0;border-radius:0;}
#cat-output .cat-price,#cat-output .cat-price.ws,#cat-output .cat-vr-price,#cat-output .cat-vr-price.ws{color:#111;font-family:Georgia,'Times New Roman',serif;font-weight:400;}
#cat-output .cat-price-row,#cat-output .cat-var-table{border-top:1px solid #111;padding-top:7px;margin-top:7px;}
#cat-output .cat-price{font-size:16px;}
#cat-output .cat-price-note,#cat-output .cat-price-exvat,#cat-output .cat-vr-exvat,#cat-output .cat-sku{color:#777;font-size:8px;line-height:1.5;}
#cat-output .cat-var-table{max-height:86px;overflow:hidden;}
#cat-output .cat-vr{padding:4px 0;}
#cat-output .cat-vr-name{font-size:8.5px;}
#cat-output .cat-vr-price{font-size:10px;}
#cat-output .cat-page-foot{background:#111;color:#fff;border-top:none;margin:12px 28px 0;padding:10px 12px;}
#cat-output .cat-foot-info,#cat-output .cat-foot-info strong,#cat-output .cat-foot-tag,#cat-output .cat-foot-pg,#cat-output .cat-foot-pg span{color:#fff;}

/* ══ WHATSAPP PHONE ══ */
#cat-output .cat-wa-phone{width:380px;margin:0 auto;background:#ECE5DD;border-radius:22px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.22);}
#cat-output .cat-wa-bar{background:#111;height:28px;display:flex;align-items:center;justify-content:center;}
#cat-output .cat-wa-notch{width:80px;height:4px;border-radius:3px;background:rgba(255,255,255,.2);}
#cat-output .cat-wa-scroll{max-height:78vh;overflow-y:auto;background:#ECE5DD;}
#cat-output .cat-wa-head{background:#075E54;padding:12px 16px;display:flex;align-items:center;gap:11px;position:sticky;top:0;z-index:10;}
#cat-output .cat-wa-head-logo{width:38px;height:38px;border-radius:50%;background:#128C7E;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:rgba(255,255,255,.7);font-family:Georgia,serif;overflow:hidden;flex-shrink:0;}
#cat-output .cat-wa-head-logo img{width:100%;height:100%;object-fit:cover;}
#cat-output .cat-wa-head-name{font-size:14px;font-weight:600;color:#fff;}
#cat-output .cat-wa-head-sub{font-size:9px;color:rgba(255,255,255,.55);margin-top:1px;}
#cat-output .cat-wa-vat{background:#fff;padding:7px 14px;font-size:10px;font-weight:600;text-align:center;border-bottom:1px solid #e5e7eb;}
#cat-output .cat-wa-btns{display:flex;gap:7px;padding:9px 11px;background:#f9fafb;border-bottom:1px solid #e5e7eb;}
#cat-output .cat-wa-btn-share{flex:1;background:#25D366;color:#fff;border:none;border-radius:7px;padding:9px;font-size:10px;font-weight:700;cursor:pointer;}
#cat-output .cat-wa-btn-pdf{background:#075E54;color:#fff;border:none;border-radius:7px;padding:9px 12px;font-size:10px;font-weight:700;cursor:pointer;}
#cat-output .cat-wa-order{margin:9px 11px;border-radius:9px;overflow:hidden;border:1px solid #e5e7eb;display:none;background:#fff;}
#cat-output .cat-wa-order.show{display:block;}
#cat-output .cat-wa-order-hd{background:#f3f4f6;padding:8px 13px;font-size:9px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#374151;border-bottom:1px solid #e5e7eb;}
#cat-output .cat-wa-order-line{display:flex;justify-content:space-between;padding:6px 13px;font-size:11px;border-bottom:1px solid #f9fafb;color:#374151;}
#cat-output .cat-wa-order-total{background:#111;color:#fff;padding:8px 13px;display:flex;justify-content:space-between;font-size:11px;font-weight:700;}
#cat-output .cat-wa-cat{padding:9px 13px 5px;margin-top:5px;font-family:Georgia,serif;font-size:14px;font-weight:700;color:#111;border-bottom:1px solid rgba(0,0,0,.06);}
#cat-output .cat-wa-grid{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#e5e7eb;}
#cat-output .cat-wa-card{background:#fff;display:flex;flex-direction:column;}
#cat-output .cat-wa-card-img{aspect-ratio:1;overflow:hidden;background:#f5f5f5;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;color:#ccc;}
#cat-output .cat-wa-card-img img{width:100%;height:100%;object-fit:cover;}
#cat-output .cat-wa-card-body{padding:8px 9px 10px;}
#cat-output .cat-wa-card-name{font-family:Georgia,serif;font-size:11px;font-weight:700;color:#111;line-height:1.3;margin-bottom:2px;}
#cat-output .cat-wa-card-price{font-size:13px;font-weight:700;color:#111;margin-bottom:1px;}
#cat-output .cat-wa-card-price.ws{color:#C4973A;}
#cat-output .cat-wa-card-vat{font-size:7px;color:#9ca3af;margin-bottom:4px;}
#cat-output .cat-wa-suggest{font-size:8px;font-weight:700;color:#4A6B50;margin-bottom:5px;}
#cat-output .cat-wa-qty-row{display:flex;align-items:center;gap:4px;margin-top:5px;}
#cat-output .cat-wa-q-btn{width:24px;height:24px;border-radius:50%;border:1px solid #e5e7eb;background:#fff;cursor:pointer;font-size:15px;font-weight:600;color:#111;display:flex;align-items:center;justify-content:center;line-height:1;}
#cat-output .cat-wa-q-val{font-size:11px;font-weight:700;min-width:16px;text-align:center;}
#cat-output .cat-wa-q-add{flex:1;background:#075E54;color:#fff;border:none;border-radius:4px;padding:4px 5px;font-size:8px;font-weight:700;cursor:pointer;}
#cat-output .cat-wa-q-add.ws{background:#C4973A;}
#cat-output .cat-wa-oos{font-size:9px;font-weight:700;color:#dc2626;margin-top:5px;}
#cat-output .cat-wa-send{display:flex;align-items:center;justify-content:center;gap:7px;background:#25D366;color:#fff;border:none;border-radius:9px;margin:11px;padding:12px;width:calc(100% - 22px);font-size:11px;font-weight:700;cursor:pointer;}
#cat-output .cat-wa-foot{padding:9px 13px 16px;text-align:center;font-size:8px;color:#9ca3af;line-height:1.8;}

/* ══ PRINT ══ */
@media print{
  @page{size:A4 portrait;margin:0;}
  .catalogue{width:210mm!important;box-shadow:none!important;margin:0!important;}
  .cat-cover{height:297mm!important;page-break-after:always!important;break-after:page!important;}
  .cat-contact{min-height:297mm!important;page-break-before:always!important;break-before:page!important;}
  .cat-section{page-break-inside:auto;break-inside:auto;}
  .cat-grid{page-break-inside:auto;break-inside:auto;}
  .cat-card{break-inside:avoid;page-break-inside:avoid;}
  .cat-page-foot{break-inside:avoid;}
  .cat-sec-header{break-after:avoid;}
}
`;
  D.head.appendChild(s);
}

// ── CATALOGUE PAGE ──────────────────────────────────────────────── ────────────────────────────────────────────────
function modernCatPage(){
  var isWS=typeof CAT!=='undefined'&&CAT.type==='wholesale';
  function heading(t){return el('div',{style:{fontSize:'10px',fontWeight:'800',letterSpacing:'1.3px',textTransform:'uppercase',color:'#6B7C93',marginBottom:'8px'}},[t]);}
  function field(id,placeholder,value,width){
    var inp=el('input',{id:id,cls:'hinp',placeholder:placeholder,value:value||'',style:{width:width||'100%',borderRadius:'12px',marginBottom:'8px'}});
    inp.addEventListener('input',function(){if(typeof catInputChange==='function')catInputChange();});
    inp.addEventListener('keydown',function(e){e.stopPropagation();});
    return inp;
  }
  function panel(kids,top){return el('div',{style:{padding:'16px 18px 0',borderTop:top?'1px solid #E6EEF2':'none',marginTop:top?'14px':'0'}},kids);}
  return el('div',{cls:'hpage'},[
    el('div',{style:{display:'flex',height:'100%',overflow:'hidden'}},[
      el('div',{style:{width:'300px',minWidth:'300px',background:'#F7FBFC',color:'#243B53',display:'flex',flexDirection:'column',overflowY:'auto',borderRight:'1px solid #E6EEF2',boxShadow:'8px 0 24px rgba(36,59,83,.05)'}},[
        el('div',{style:{padding:'20px',borderBottom:'1px solid #E6EEF2',background:'#fff'}},[
          el('div',{style:{display:'flex',alignItems:'center',gap:'10px',fontWeight:'800',fontSize:'16px',color:'#243B53'}},[icon('catalogue','19px'),el('span',{},[CFG.store_name||'Hambelela Organic'])]),
          el('div',{style:{fontSize:'10px',letterSpacing:'1.4px',textTransform:'uppercase',color:'#6B7C93',marginTop:'5px'}},[CFG.location||'Natural Organic Pure']),
          el('div',{style:{display:'inline-flex',alignItems:'center',gap:'6px',background:'#CDEFF4',color:'#247E94',fontSize:'10px',fontWeight:'800',letterSpacing:'1px',textTransform:'uppercase',padding:'5px 10px',borderRadius:'999px',marginTop:'12px'}},[icon('download','13px'),el('span',{},['Catalogue Generator'])]),
        ]),
        panel([heading('Preview Mode'),el('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',background:'#EEF8FB',border:'1px solid #E6EEF2',borderRadius:'14px',overflow:'hidden',padding:'4px'}},[
          el('button',{id:'cat-tab-preview',style:{padding:'9px',fontSize:'10px',fontWeight:'800',border:'none',borderRadius:'10px',cursor:'pointer',background:'#4FB8D3',color:'#fff'},onClick:function(){if(typeof catSetMode==='function')catSetMode('preview');}},[icon('print','13px'),el('span',{style:{marginLeft:'5px'}},['Print'])]),
          el('button',{id:'cat-tab-whatsapp',style:{padding:'9px',fontSize:'10px',fontWeight:'800',border:'none',borderRadius:'10px',cursor:'pointer',background:'transparent',color:'#6B7C93'},onClick:function(){if(typeof catSetMode==='function')catSetMode('whatsapp');}},[icon('phone','13px'),el('span',{style:{marginLeft:'5px'}},['WhatsApp'])]),
        ])],false),
        panel([heading('Catalogue Type'),el('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',borderRadius:'14px',overflow:'hidden',border:'1px solid #E6EEF2',background:'#fff',padding:'4px'}},[
          el('button',{style:{padding:'9px',fontSize:'11px',fontWeight:'800',border:'none',borderRadius:'10px',cursor:'pointer',background:(!isWS?'#4FB8D3':'transparent'),color:(!isWS?'#fff':'#6B7C93')},onClick:function(){if(typeof CAT!=='undefined')CAT.type='retail';redraw();setTimeout(function(){if(typeof catRender==='function')catRender();},50);}},['Retail']),
          el('button',{style:{padding:'9px',fontSize:'11px',fontWeight:'800',border:'none',borderRadius:'10px',cursor:'pointer',background:(isWS?'#84AEEF':'transparent'),color:(isWS?'#fff':'#6B7C93')},onClick:function(){if(typeof CAT!=='undefined')CAT.type='wholesale';redraw();setTimeout(function(){if(typeof catRender==='function')catRender();},50);}},['Wholesale']),
        ]),el('div',{style:{fontSize:'11px',color:'#6B7C93',lineHeight:'1.45',marginTop:'8px'}},['Retail prices include VAT. Wholesale prices exclude VAT.'])],true),
        panel(isWS?[heading('Catalogue Details'),field('cat-inp-title','Catalogue title','HAMBELELA ORGANIC PRICELIST'),field('cat-inp-tagline','Tagline','Professional product pricelist'),field('cat-inp-year','Year',new Date().getFullYear().toString(),'120px')]:[heading('Complete retail pricelist'),el('p',{style:{fontSize:'12px',lineHeight:'1.6',margin:'0'}},['Product photos, all variations and current prices. Download the complete catalogue in one PDF. Best sellers are based on category sales; New means added in the last 30 days.'])],true),
        panel([
          el('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'8px',marginBottom:'8px'}},[heading('Category Filters'),el('span',{id:'cat-selected-count',style:{fontSize:'10px',fontWeight:'800',color:'#247E94',background:'#CDEFF4',padding:'4px 8px',borderRadius:'999px'}},['All'])]),
          (function(){var inp=el('input',{id:'cat-category-search',cls:'hinp',placeholder:'Search category',style:{width:'100%',borderRadius:'12px',marginBottom:'8px'}});inp.addEventListener('input',function(){if(typeof catBuildFilter==='function')catBuildFilter();});inp.addEventListener('keydown',function(e){e.stopPropagation();});return inp;})(),
          el('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'7px',marginBottom:'9px'}},[
            el('button',{cls:'hbtn hbtn-sm',style:{justifyContent:'center'},onClick:function(){if(typeof CAT!=='undefined'&&typeof catAllCategories==='function'){CAT.selectedCats=catAllCategories();if(typeof catBuildFilter==='function')catBuildFilter();if(typeof catRender==='function')catRender();}}},['Select All']),
            el('button',{cls:'hbtn hbtn-sm',style:{justifyContent:'center'},onClick:function(){if(typeof CAT!=='undefined'){CAT.selectedCats=[];if(typeof catBuildFilter==='function')catBuildFilter();if(typeof catRender==='function')catRender();}}},['Clear All']),
          ]),
          el('div',{id:'cat-filter-chips',style:{display:'flex',flexWrap:'wrap',gap:'6px'}},[]),
        ],true),
        el('div',{style:{padding:'16px 18px 20px',marginTop:'auto',display:'flex',flexDirection:'column',gap:'8px'}},[
          el('button',{cls:'hbtn hbtn-primary',style:{justifyContent:'center'},onClick:function(){if(typeof catDownloadPDF==='function')catDownloadPDF();}},[icon('download','15px'),el('span',{},['Download PDF Pricelist'])]),
          el('button',{cls:'hbtn',style:{justifyContent:'center'},onClick:function(){if(typeof catDoPrint==='function')catDoPrint();}},[icon('print','15px'),el('span',{},['Print Catalogue'])]),
          el('button',{cls:'hbtn',style:{justifyContent:'center'},onClick:function(){if(typeof catDownloadCompleteRetail==='function')catDownloadCompleteRetail();}},['Download Complete Retail PDF']),
          el('button',{cls:'hbtn',style:{justifyContent:'center'},onClick:function(){if(typeof CAT!=='undefined')CAT.type='wholesale';if(typeof catRender==='function')catRender();if(typeof catDownloadPDF==='function')catDownloadPDF();}},['Download Wholesale Pricelist']),
          el('button',{cls:'hbtn',style:{justifyContent:'center',background:'#ECFDF5',borderColor:'#C8E6C9',color:'#247E94'},onClick:function(){if(typeof catWAShare==='function')catWAShare();}},[icon('phone','15px'),el('span',{},['Share on WhatsApp'])]),
          el('button',{cls:'hbtn',style:{justifyContent:'center',fontSize:'11px'},onClick:function(){if(typeof initCataloguePage==='function'){if(typeof CAT!=='undefined')CAT.loaded=false;initCataloguePage();}}},[icon('refresh','14px'),el('span',{},['Reload from WooCommerce'])]),
        ]),
      ]),
      el('div',{style:{flex:'1',overflowY:'auto',background:'#EEF8FB',padding:'28px'}},[
        el('div',{id:'cat-preview-label',style:{fontSize:'10px',fontWeight:'800',letterSpacing:'2px',textTransform:'uppercase',color:'#6B7C93',textAlign:'center',marginBottom:'18px'}},['Catalogue Preview - A4 Format']),
        el('div',{id:'cat-output',style:{}},[el('div',{style:{textAlign:'center',padding:'60px 20px',color:'#6B7C93',fontSize:'13px'}},['Loading catalogue from WooCommerce...'])]),
      ]),
    ]),
  ]);
}

function catPage(){
  // Inject catalogue CSS once
  if(!D.getElementById('hpos-cat-css')) injectCatalogueCSS();
  // Initialise catalogue data on first visit
  setTimeout(function(){ if(typeof initCataloguePage==='function') initCataloguePage(); },50);
  var isWS = typeof CAT!=='undefined' && CAT.type==='wholesale';
  return modernCatPage();
  return el('div',{cls:'hpage'},[
    el('div',{style:{display:'flex',height:'100%',overflow:'hidden'}},[
      // Sidebar
      el('div',{style:{width:'270px',minWidth:'270px',background:'#2A2A2A',color:'#fff',display:'flex',flexDirection:'column',overflowY:'auto'}},[
        el('div',{style:{padding:'20px',borderBottom:'1px solid rgba(255,255,255,.08)'}},[
          el('div',{style:{fontFamily:"'Cormorant Garamond',serif",fontSize:'17px'}},[CFG.store_name||'Hambelela Organic']),
          el('div',{style:{fontSize:'9px',letterSpacing:'2px',textTransform:'uppercase',opacity:'.4',marginTop:'3px'}},[CFG.location||'Natural · Organic · Pure']),
          el('div',{style:{display:'inline-block',background:'#6B8F71',color:'#fff',fontSize:'9px',fontWeight:'700',letterSpacing:'1.5px',textTransform:'uppercase',padding:'3px 10px',borderRadius:'4px',marginTop:'10px'}},['📰 Catalogue Generator']),
        ]),
        // Mode
        el('div',{style:{padding:'16px 18px 0'}},[
          el('div',{style:{fontSize:'9px',fontWeight:'700',letterSpacing:'2.5px',textTransform:'uppercase',color:'rgba(255,255,255,.35)',marginBottom:'7px'}},['View Mode']),
          el('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',background:'rgba(255,255,255,.05)',borderRadius:'6px',overflow:'hidden',marginBottom:'10px'}},[
            el('button',{id:'cat-tab-preview',style:{padding:'8px',fontSize:'9px',fontWeight:'700',letterSpacing:'1px',textTransform:'uppercase',border:'none',cursor:'pointer',background:'rgba(255,255,255,.12)',color:'#fff'},onClick:function(){catSetMode('preview');}},['📄 Print']),
            el('button',{id:'cat-tab-whatsapp',style:{padding:'8px',fontSize:'9px',fontWeight:'700',letterSpacing:'1px',textTransform:'uppercase',border:'none',cursor:'pointer',background:'transparent',color:'rgba(255,255,255,.4)'},onClick:function(){catSetMode('whatsapp');}},['📱 WhatsApp']),
          ]),
        ]),
        // Type
        el('div',{style:{padding:'0 18px 0',borderTop:'1px solid rgba(255,255,255,.07)',marginTop:'14px',paddingTop:'16px'}},[
          el('div',{style:{fontSize:'9px',fontWeight:'700',letterSpacing:'2.5px',textTransform:'uppercase',color:'rgba(255,255,255,.35)',marginBottom:'7px'}},['Catalogue Type']),
          el('div',{style:{display:'grid',gridTemplateColumns:'1fr 1fr',borderRadius:'6px',overflow:'hidden',border:'1px solid rgba(255,255,255,.12)',marginBottom:'8px'}},[
            el('button',{style:{padding:'8px',fontSize:'10px',fontWeight:'700',border:'none',cursor:'pointer',background:(!isWS?'#6B8F71':'rgba(255,255,255,.04)'),color:(!isWS?'#fff':'rgba(255,255,255,.45)')},onClick:function(){if(typeof CAT!=='undefined')CAT.type='retail';catPage();catRender&&catRender();}},['Retail']),
            el('button',{style:{padding:'8px',fontSize:'10px',fontWeight:'700',border:'none',cursor:'pointer',background:(isWS?'#C4973A':'rgba(255,255,255,.04)'),color:(isWS?'#fff':'rgba(255,255,255,.45)')},onClick:function(){if(typeof CAT!=='undefined')CAT.type='wholesale';catPage();catRender&&catRender();}},['🏪 Wholesale']),
          ]),
          el('div',{style:{fontSize:'9px',color:'rgba(255,255,255,.3)',lineHeight:'1.4',marginBottom:'14px'}},['Retail: prices include VAT. Wholesale: prices exclude VAT.']),
        ]),
        // Details
        el('div',{style:{padding:'0 18px 0',borderTop:'1px solid rgba(255,255,255,.07)',marginTop:'0',paddingTop:'16px'}},[
          el('div',{style:{fontSize:'9px',fontWeight:'700',letterSpacing:'2.5px',textTransform:'uppercase',color:'rgba(255,255,255,.35)',marginBottom:'7px'}},['Catalogue Details']),
          (function(){var inp=el('input',{id:'cat-inp-title',style:{width:'100%',background:'rgba(255,255,255,.07)',border:'1px solid rgba(255,255,255,.12)',borderRadius:'6px',color:'#fff',padding:'8px 11px',fontFamily:'DM Sans,sans-serif',fontSize:'12px',outline:'none',marginBottom:'7px'},placeholder:'Catalogue title'});inp.value='HAMBELELA ORGANIC PRICELIST';inp.addEventListener('input',function(){if(typeof catInputChange==='function')catInputChange();});inp.addEventListener('keydown',function(e){e.stopPropagation();});return inp;})(),
          (function(){var inp=el('input',{id:'cat-inp-tagline',style:{width:'100%',background:'rgba(255,255,255,.07)',border:'1px solid rgba(255,255,255,.12)',borderRadius:'6px',color:'#fff',padding:'8px 11px',fontFamily:'DM Sans,sans-serif',fontSize:'12px',outline:'none',marginBottom:'7px'},placeholder:'Tagline'});inp.value='Professional product pricelist';inp.addEventListener('input',function(){if(typeof catInputChange==='function')catInputChange();});inp.addEventListener('keydown',function(e){e.stopPropagation();});return inp;})(),
          (function(){var inp=el('input',{id:'cat-inp-year',style:{width:'100px',background:'rgba(255,255,255,.07)',border:'1px solid rgba(255,255,255,.12)',borderRadius:'6px',color:'#fff',padding:'8px 11px',fontFamily:'DM Sans,sans-serif',fontSize:'12px',outline:'none',marginBottom:'7px'},placeholder:'Year'});inp.value=new Date().getFullYear().toString();inp.addEventListener('input',function(){if(typeof catInputChange==='function')catInputChange();});inp.addEventListener('keydown',function(e){e.stopPropagation();});return inp;})(),
        ]),
        // Category filter
        el('div',{style:{padding:'0 18px 0',borderTop:'1px solid rgba(255,255,255,.07)',marginTop:'14px',paddingTop:'16px'}},[
          el('div',{style:{fontSize:'9px',fontWeight:'700',letterSpacing:'2.5px',textTransform:'uppercase',color:'rgba(255,255,255,.35)',marginBottom:'7px'}},['Filter Categories']),
          el('div',{id:'cat-filter-chips',style:{display:'flex',flexWrap:'wrap',gap:'5px'}},[]),
        ]),
        // Actions
        el('div',{style:{padding:'16px 18px 20px',marginTop:'auto',display:'flex',flexDirection:'column',gap:'7px'}},[
          el('button',{cls:'hbtn hbtn-primary',style:{fontSize:'10px',letterSpacing:'1.5px'},onClick:function(){if(typeof catDoPrint==='function')catDoPrint();}},['🖨 Print / Save as PDF']),
          el('button',{cls:'hbtn',style:{background:'#25D366',color:'#fff',border:'none',fontSize:'10px',letterSpacing:'1.5px'},onClick:function(){if(typeof catWAShare==='function')catWAShare();}},['📲 Share on WhatsApp']),
          el('button',{cls:'hbtn',style:{background:'rgba(255,255,255,.07)',border:'1px solid rgba(255,255,255,.12)',color:'rgba(255,255,255,.6)',fontSize:'9px'},onClick:function(){if(typeof initCataloguePage==='function'){if(typeof CAT!=='undefined')CAT.loaded=false;initCataloguePage();}}},['↻ Reload from WooCommerce']),
        ]),
      ]),
      // Preview
      el('div',{style:{flex:'1',overflowY:'auto',background:'#DDD9D1',padding:'28px'}},[
        el('div',{id:'cat-preview-label',style:{fontSize:'9px',fontWeight:'700',letterSpacing:'3px',textTransform:'uppercase',color:'#999',textAlign:'center',marginBottom:'18px'}},['CATALOGUE PREVIEW — A4 FORMAT']),
        el('div',{id:'cat-output',style:{}},[
          el('div',{style:{textAlign:'center',padding:'60px 20px',color:'#999',fontSize:'13px'}},['Loading catalogue from WooCommerce…']),
        ]),
      ]),
    ]),
  ]);
}

// ── WHOLESALE ADMIN PAGE ──────────────────────────────────────────
function wsAdminPage(){
  var state = S._wsAdmin || {tab:'applications', customers:null, loading:false};
  S._wsAdmin = state;

  if(!state.customers && !state.loading){
    state.loading = true;
    api('/wholesale/customers').then(function(d){
      state.customers = Array.isArray(d)?d:[];
      state.loading   = false;
      redraw();
    }).catch(function(){ state.loading=false; redraw(); });
  }

  var tabs = [
    {k:'applications', label:'📋 Applications'},
    {k:'approved',     label:'✅ Approved'},
    {k:'links',        label:'🔗 Portal Links'},
  ];

  var customers = state.customers || [];
  var pending  = customers.filter(function(c){return c.status==='pending';});
  var approved = customers.filter(function(c){return c.status==='approved';});
  var rejected = customers.filter(function(c){return c.status==='rejected';});

  function approveApp(id){
    api('/wholesale/approve',{method:'POST',body:JSON.stringify({id:id})}).then(function(r){
      if(r.success){toast('Account approved and email sent','ok');state.customers=null;redraw();}
      else toast(r.error||'Error','err');
    });
  }
  function rejectApp(id){
    if(!confirm('Reject this application?')) return;
    api('/wholesale/reject',{method:'POST',body:JSON.stringify({id:id})}).then(function(r){
      if(r.success){toast('Application rejected','ok');state.customers=null;redraw();}
    });
  }

  var tabContent;
  if(state.loading){
    tabContent = el('div',{cls:'hloading'},[el('div',{cls:'hspinner'},[]),' Loading…']);
  } else if(state.tab==='applications'){
    tabContent = pending.length ? el('div',{},[
      el('table',{cls:'htbl'},[
        el('thead',{},[el('tr',{},['Business','Contact','Email','Phone','City','Type','Date','Actions'].map(th))]),
        el('tbody',{},pending.map(function(c){
          return el('tr',{},[
            td(el('strong',{},[c.business_name])),
            td(c.contact_person),td(c.email),td(c.phone),td(c.city),td(c.business_type),
            td(c.created_at?c.created_at.slice(0,10):''),
            td(el('div',{style:{display:'flex',gap:'6px'}},[
              el('button',{cls:'hbtn hbtn-primary',style:{fontSize:'10px',padding:'5px 12px'},onClick:function(){approveApp(c.id);}},['✓ Approve']),
              el('button',{cls:'hbtn',style:{fontSize:'10px',padding:'5px 12px',color:'#dc2626',borderColor:'#dc2626'},onClick:function(){rejectApp(c.id);}},['✕ Reject']),
            ])),
          ]);
        })),
      ]),
    ]) : el('div',{cls:'hempty2'},['No pending applications.']);
  } else if(state.tab==='approved'){
    tabContent = approved.length ? el('table',{cls:'htbl'},[
      el('thead',{},[el('tr',{},['Business','Contact','Email','Phone','Type','Approved'].map(th))]),
      el('tbody',{},approved.map(function(c){
        return el('tr',{},[
          td(el('strong',{},[c.business_name])),
          td(c.contact_person),td(c.email),td(c.phone),td(c.business_type),
          td(c.approved_at?c.approved_at.slice(0,10):''),
        ]);
      })),
    ]) : el('div',{cls:'hempty2'},['No approved accounts yet.']);
  } else if(state.tab==='links'){
    var siteUrl = SITE_URL||'';
    var links = [
      {label:'Register Page',   url:siteUrl+'/wholesale-register'},
      {label:'Login Page',      url:siteUrl+'/wholesale-login'},
      {label:'Dashboard',       url:siteUrl+'/wholesale-dashboard'},
      {label:'Catalogue',       url:siteUrl+'/wholesale-catalogue'},
      {label:'My Orders',       url:siteUrl+'/wholesale-orders'},
      {label:'My Invoices',     url:siteUrl+'/wholesale-invoices'},
    ];
    tabContent = el('div',{},[
      el('p',{style:{fontSize:'12px',color:'#6b7280',marginBottom:'16px'}},['Share the Register link with new wholesale customers. All pages are automatically created on your website.']),
      el('div',{style:{display:'flex',flexDirection:'column',gap:'10px'}},links.map(function(l){
        return el('div',{style:{display:'flex',alignItems:'center',gap:'12px',background:'#f9fafb',border:'1px solid #e5e7eb',borderRadius:'7px',padding:'12px 16px'}},[
          el('div',{style:{fontWeight:'600',fontSize:'12px',minWidth:'140px'}},[l.label]),
          el('code',{style:{flex:'1',fontSize:'11px',color:'#6b7280',background:'#fff',border:'1px solid #e5e7eb',borderRadius:'4px',padding:'4px 8px'}},[l.url]),
          el('a',{cls:'hbtn',href:l.url,target:'_blank',style:{fontSize:'10px',padding:'5px 12px'}},['Open →']),
        ]);
      })),
    ]);
  }

  return el('div',{cls:'hpage',style:{padding:'28px',overflowY:'auto'}},[
    el('div',{style:{maxWidth:'900px'}},[
      el('div',{style:{marginBottom:'24px'}},[
        el('h2',{style:{fontFamily:"'Cormorant Garamond',serif",fontSize:'26px',fontWeight:'400',color:'#1a1a1a',letterSpacing:'-.3px'}},['🏪 Wholesale Portal Admin']),
        el('p',{style:{fontSize:'12px',color:'#6b7280',marginTop:'4px'}},['Manage wholesale applications, approved accounts and portal links.']),
      ]),
      // Summary cards
      el('div',{cls:'hsumcards',style:{marginBottom:'24px'}},[
        scard('Pending Applications',String(pending.length),'awaiting review'),
        scard('Approved Accounts',String(approved.length),'active wholesale buyers'),
        scard('Rejected',String(rejected.length),'applications declined'),
      ]),
      // Tabs
      el('div',{style:{display:'flex',gap:'4px',borderBottom:'2px solid #e5e7eb',marginBottom:'20px'}},
        tabs.map(function(t){
          var active = state.tab===t.k;
          return el('button',{
            style:{padding:'9px 18px',fontSize:'11px',fontWeight:'700',letterSpacing:'.5px',
                   border:'none',cursor:'pointer',borderRadius:'6px 6px 0 0',
                   background:active?'#fff':'transparent',
                   color:active?'#2a2a2a':'#9ca3af',
                   borderBottom:active?'2px solid #6B8F71':'2px solid transparent',
                   marginBottom:'-2px'},
            onClick:function(){state.tab=t.k;redraw();}
          },[t.label+(t.k==='applications'&&pending.length?' ('+pending.length+')':'')]);
        })
      ),
      tabContent,
    ]),
  ]);
}

// ── WHOLESALE PRODUCTS PAGE ───────────────────────────────────────
function wsProductsPage(){
  // Admin-only guard
  var isAdmin = true; // PHP already restricts menu to manage_options; double-check via CFG if needed

  var ws = S._wsProds || {products:[], loading:false, loaded:false, saving:{}, bulk:{mode:'',val:'',applying:false}, q:''};
  S._wsProds = ws;

  if(!ws.loaded && !ws.loading){
    ws.loading = true;
    apiForce('/catalogue/products').then(function(d){
      ws.products = Array.isArray(d) ? d : [];
      ws.products.forEach(function(p){
        p._wsEdit   = p.wholesale_price  != null ? String(p.wholesale_price)  : '';
        p._moqEdit  = p.moq              != null ? String(p.moq)              : '';
        p._sqEdit   = p.suggested_qty    != null ? String(p.suggested_qty)    : '';
      });
      ws.loaded  = true;
      ws.loading = false;
      var count = ws.products.length;
      toast('✓ '+count+' products loaded from WooCommerce','ok');
      redraw();
    }).catch(function(e){ ws.loading=false; toast('Reload failed: '+(e.message||'unknown error'),'err'); redraw(); });
  }

  function saveRow(p){
    ws.saving[p.id] = true; redraw();
    api('/catalogue/products/'+p.id+'/wholesale',{method:'POST',body:JSON.stringify({
      wholesale_price: p._wsEdit  === '' ? null : parseFloat(p._wsEdit),
      moq:             p._moqEdit === '' ? null : parseInt(p._moqEdit),
      suggested_qty:   p._sqEdit  === '' ? null : parseInt(p._sqEdit),
    })}).then(function(r){
      ws.saving[p.id] = false;
      if(r.success){ p.wholesale_price=r.wholesale_price; p.moq=r.moq; p.suggested_qty=r.suggested_qty; }
      else toast(r.error||'Save failed','err');
      redraw();
    }).catch(function(){ ws.saving[p.id]=false; toast('Save failed','err'); redraw(); });
  }

  function applyBulk(){
    if(!ws.bulk.val||isNaN(parseFloat(ws.bulk.val))){ toast('Enter a valid number','err'); return; }
    ws.bulk.applying = true;
    var v = parseFloat(ws.bulk.val);
    ws.products.forEach(function(p){
      var retail_exvat = (p.regular_price || p.price) / 1.15;
      var current = p.wholesale_price || (retail_exvat * 0.60);
      var newPrice;
      if(ws.bulk.mode==='pct_up')   newPrice = Math.round(current * (1 + v/100) * 100)/100;
      else if(ws.bulk.mode==='pct_dn') newPrice = Math.round(current * (1 - v/100) * 100)/100;
      else if(ws.bulk.mode==='margin') newPrice = Math.round(retail_exvat * (v/100) * 100)/100;
      else if(ws.bulk.mode==='fixed')  newPrice = Math.round(current + v, 100)/100;
      if(newPrice && newPrice > 0){ p._wsEdit = String(newPrice); p.wholesale_price = newPrice; }
    });
    // Save all at once
    var saves = ws.products.map(function(p){
      return api('/catalogue/products/'+p.id+'/wholesale',{method:'POST',body:JSON.stringify({
        wholesale_price: p.wholesale_price,
        moq: p.moq,
        suggested_qty: p.suggested_qty,
      })});
    });
    Promise.all(saves).then(function(){
      ws.bulk.applying = false;
      ws.bulk.val = '';
      toast('Bulk update applied to '+ws.products.length+' products','ok');
      redraw();
    }).catch(function(){ ws.bulk.applying=false; toast('Bulk save failed','err'); redraw(); });
  }

  var filtered = ws.products.filter(function(p){
    if(!ws.q) return true;
    return (p.name+' '+(p.sku||'')+' '+(p.category||'')).toLowerCase().indexOf(ws.q.toLowerCase())>-1;
  });

  var stockDot = function(p){
    if(!p.stock_qty||p.stock_qty<=0||p.stock_status==='outofstock') return el('span',{cls:'hbadge',style:{background:'var(--redl)',color:'var(--red)',fontSize:'9px'}},['Out of Stock']);
    if(p.stock_qty<=5) return el('span',{cls:'hbadge',style:{background:'var(--yell)',color:'var(--yel)',fontSize:'9px'}},['Low: '+p.stock_qty]);
    return el('span',{cls:'hbadge',style:{background:'var(--grnl)',color:'var(--grn)',fontSize:'9px'}},[''+p.stock_qty]);
  };

  var bulkModes = [
    {k:'pct_up',   label:'Increase by %'},
    {k:'pct_dn',   label:'Decrease by %'},
    {k:'margin',   label:'Set margin % of retail ex-VAT'},
    {k:'fixed',    label:'Add fixed amount (N$)'},
  ];

  return el('div',{cls:'hpage',style:{display:'flex',flexDirection:'column',overflow:'hidden'}},[
    // Toolbar
    el('div',{cls:'hpageheader',style:{flexShrink:0,borderBottom:'1px solid var(--bd)',padding:'14px 20px',background:'var(--sur)',display:'flex',alignItems:'center',gap:'14px',flexWrap:'wrap'}},[
      el('div',{style:{flex:'1'}},[
        el('div',{style:{fontSize:'16px',fontWeight:'700',color:'var(--tx)'}},['📦 Wholesale Products']),
        el('div',{style:{fontSize:'11px',color:'var(--tx3)',marginTop:'2px'}},['Edit wholesale prices, MOQ and suggested quantities. Changes update the catalogue and portal instantly.']),
      ]),
      // Search
      (function(){
        var inp = el('input',{cls:'hsinp',style:{width:'200px'},placeholder:'Search products…'});
        inp.value = ws.q||'';
        inp.addEventListener('input',function(){ ws.q=this.value; redraw(); });
        inp.addEventListener('keydown',function(e){e.stopPropagation();});
        return inp;
      })(),
      el('button',{cls:'hbtn',style:{fontSize:'11px',opacity:ws.loading?.5:1},
        disabled:ws.loading,
        onClick:function(){
          if(ws.loading)return;
          // Full reset — wipe everything so fresh data comes in
          S._wsProds={products:[],loading:false,loaded:false,saving:{},bulk:{mode:'',val:'',applying:false},q:ws.q};
          S.products=[]; S.cats=['All']; S.gridPage=0;
          loadProducts(true);  // force-reload POS product grid with cache-busting
          redraw();            // triggers wsProductsPage to re-fetch catalogue/products below
        }
      },[ws.loading?'⏳ Syncing…':'↻ Reload from WooCommerce']),
    ]),

    // Bulk edit bar
    el('div',{style:{flexShrink:0,background:'#fffbeb',borderBottom:'1px solid #fcd34d',padding:'10px 20px',display:'flex',alignItems:'center',gap:'10px',flexWrap:'wrap'}},[
      el('span',{style:{fontSize:'11px',fontWeight:'700',color:'#92400e',letterSpacing:'.5px',textTransform:'uppercase'}},['⚡ Bulk Edit']),
      (function(){
        var sel = el('select',{style:{fontSize:'11px',padding:'5px 8px',border:'1px solid #fcd34d',borderRadius:'5px',background:'#fff',cursor:'pointer'}});
        sel.innerHTML = '<option value="">— Select action —</option>';
        bulkModes.forEach(function(m){ sel.innerHTML += '<option value="'+m.k+'">'+m.label+'</option>'; });
        sel.value = ws.bulk.mode||'';
        sel.addEventListener('change',function(){ ws.bulk.mode=this.value; redraw(); });
        return sel;
      })(),
      (function(){
        var inp = el('input',{style:{width:'90px',fontSize:'11px',padding:'5px 9px',border:'1px solid #fcd34d',borderRadius:'5px'},placeholder:'Value'});
        inp.value = ws.bulk.val||'';
        inp.addEventListener('input',function(){ ws.bulk.val=this.value; });
        inp.addEventListener('keydown',function(e){e.stopPropagation();});
        return inp;
      })(),
      el('button',{cls:'hbtn hbtn-primary',style:{fontSize:'11px',opacity:ws.bulk.applying?.6:1},onClick:function(){
        if(!ws.bulk.mode){ toast('Select an action first','err'); return; }
        if(confirm('Apply "'+ws.bulk.mode+'" to all '+(filtered.length)+' products? This will save immediately.')) applyBulk();
      }},['Apply to All']),
      el('span',{style:{fontSize:'10px',color:'#b45309'}},['Applies to all products (or filtered results if searching)']),
    ]),

    // Table
    el('div',{style:{flex:'1',overflowY:'auto',padding:'0'}},[
      ws.loading ? el('div',{cls:'hloading',style:{padding:'40px'}},[ el('div',{cls:'hspinner'},[]),' Loading products…']) :
      !filtered.length ? el('div',{cls:'hempty2',style:{padding:'40px'}},['No products found.']) :
      el('table',{cls:'htbl',style:{width:'100%'}},[
        el('thead',{},[
          el('tr',{},[
            el('th',{style:{width:'50px'}},['']),           // image
            el('th',{style:{minWidth:'160px'}},['Product']),
            el('th',{style:{width:'90px'}},['SKU']),
            el('th',{style:{width:'110px',textAlign:'right'}},['Retail Price']),
            el('th',{style:{width:'130px',textAlign:'right'}},['Wholesale Price']),
            el('th',{style:{width:'80px',textAlign:'center'}},['MOQ']),
            el('th',{style:{width:'90px',textAlign:'center'}},['Suggest Qty']),
            el('th',{style:{width:'80px',textAlign:'center'}},['Stock']),
            el('th',{style:{width:'70px',textAlign:'center'}},['Save']),
          ]),
        ]),
        el('tbody',{},filtered.map(function(p){
          var isSaving = !!ws.saving[p.id];
          var defWS = Math.round(((p.regular_price||p.price)/1.15)*0.60*100)/100;

          function numInp(val, setter, placeholder){
            var inp = el('input',{
              style:{width:'100%',padding:'5px 7px',border:'1px solid var(--bd)',borderRadius:'5px',fontSize:'12px',textAlign:'right',background:'var(--sur)'},
              placeholder: placeholder
            });
            inp.value = val;
            inp.addEventListener('input',function(){ setter(this.value); });
            inp.addEventListener('keydown',function(e){
              e.stopPropagation();
              if(e.key==='Enter') saveRow(p);
            });
            return inp;
          }

          return el('tr',{style:{opacity:isSaving?.6:1}},[
            // Image
            td(p.image
              ? el('img',{style:{width:'38px',height:'38px',objectFit:'cover',borderRadius:'5px',display:'block'},'src':p.image})
              : el('div',{style:{width:'38px',height:'38px',borderRadius:'5px',background:'var(--sur3)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'18px'}},[''])
            ),
            // Name + cat
            td(el('div',{},[
              el('div',{style:{fontWeight:'600',fontSize:'12px',color:'var(--tx)',lineHeight:'1.3'}},[p.name]),
              el('div',{style:{fontSize:'10px',color:'var(--tx3)',marginTop:'2px'}},[p.category||'']),
            ])),
            td(el('div',{style:{fontSize:'10px',color:'var(--tx3)',fontFamily:'monospace'}},[p.sku||'—'])),
            // Retail — show regular_price as the base; if a sale is active show sale price in green
            (function(){
              var regPrice = p.regular_price || p.price;
              var salePrice = p.price;
              var onSale = regPrice > salePrice + 0.01;
              var exvat_reg = Math.round(regPrice/1.15*100)/100;
              return td(el('div',{style:{textAlign:'right'}},[
                onSale
                  ? el('div',{style:{fontSize:'10px',color:'#9ca3af',textDecoration:'line-through'}},[CFG.currency+' '+regPrice.toFixed(2)])
                  : null,
                el('div',{style:{fontWeight:'600',fontSize:'12px',color:onSale?'#16a34a':'var(--tx)'}},[CFG.currency+' '+salePrice.toFixed(2)+(onSale?' 🏷':'')]),
                el('div',{style:{fontSize:'9px',color:'var(--tx4)'}},[CFG.currency+' '+exvat_reg.toFixed(2)+' ex-VAT']),
              ]));
            })(),
            // Wholesale price (editable)
            td(el('div',{style:{position:'relative'}},[
              numInp(p._wsEdit, function(v){ p._wsEdit=v; }, String(defWS)),
              p._wsEdit==='' ? el('div',{style:{fontSize:'9px',color:'var(--tx4)',marginTop:'2px',textAlign:'right'}},['Default: '+CFG.currency+' '+defWS]) : null,
            ])),
            // MOQ
            el('td',{style:{textAlign:'center',padding:'8px'}},[
              numInp(p._moqEdit, function(v){ p._moqEdit=v; }, '—'),
            ]),
            // Suggested qty
            el('td',{style:{textAlign:'center',padding:'8px'}},[
              numInp(p._sqEdit, function(v){ p._sqEdit=v; }, '—'),
            ]),
            // Stock
            el('td',{style:{textAlign:'center',padding:'8px'}},[stockDot(p)]),
            // Save button
            el('td',{style:{textAlign:'center',padding:'8px'}},[
              el('button',{
                cls:'hbtn hbtn-primary',
                style:{fontSize:'10px',padding:'5px 10px',opacity:isSaving?.5:1},
                onClick:function(){ if(!isSaving) saveRow(p); }
              },[isSaving?'…':'Save']),
            ]),
          ]);
        })),
      ]),
    ]),
  ]);
}


// ── BOOT ─────────────────────────────────────────────────────────
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',boot);
else boot();
})();
