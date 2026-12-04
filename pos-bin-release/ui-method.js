function showDeleteOrderModal(o){
  var busy=false,ready=false;
  var error=el('p',{role:'alert',style:{color:'#a32121',marginTop:'12px'}});
  var cancel=el('button',{cls:'hbtn',onClick:function(){if(!busy)showOrderDetail(o);}},['Keep order']);
  var remove=el('button',{cls:'hbtn',style:{background:'#a32121',color:'#fff',borderColor:'#a32121'},onClick:function(){
    if(busy||!ready)return;
    if(navigator.onLine===false){error.textContent='Connect to the internet before deleting an order.';return;}
    busy=true;cancel.disabled=true;remove.disabled=true;remove.textContent='Moving to Bin…';error.textContent='';
    api('/orders/'+o.id+'/trash',{method:'POST',body:JSON.stringify({confirm_order_id:o.id})}).then(function(result){
      if(!result||!result.ok||result.status!=='trash'||result.live_orders!=='trash')throw new Error('The Bin change was not confirmed. Please retry.');
      S.orderBinEpoch=(S.orderBinEpoch||0)+1;
      S.ordersRequestSeq++;
      S.orders=S.orders.filter(function(row){return String(row.id)!==String(o.id);});
      closeModal();redraw();fetchOrders({silent:true});
      toast('Order #'+o.number+' moved to the Bin and removed from Live Orders.','ok');
    }).catch(function(e){busy=false;cancel.disabled=false;remove.disabled=false;remove.textContent='Delete — move to Bin';error.textContent=e.message||'Could not delete the order. Please retry.';});
  }},['Delete — move to Bin']);
  remove.disabled=true;
  error.textContent='Checking website and Live Orders Bin…';
  api('/order-bin-status').then(function(r){
    if(!r||!r.ok||!r.ready)throw new Error('The Bin connection could not be verified. Close and try again.');
    ready=true;remove.disabled=false;error.textContent='';
  }).catch(function(e){error.textContent=e.message||'The Bin connection is unavailable. Close and try again.';});
  openModal('Delete order #'+o.number+'?',el('div',{},[
    el('p',{},[orderCustomerName(o)+' · '+fmt(o.total)]),
    el('p',{},['This moves the order to the website Bin and removes it from POS Orders and Live Orders. It can be restored from the Bin.']),
    el('p',{},['This does not refund the customer.']),error,
    el('div',{cls:'hr-acts',style:{marginTop:'16px',display:'flex',flexWrap:'wrap',gap:'8px'}},[cancel,remove])
  ]));
}


