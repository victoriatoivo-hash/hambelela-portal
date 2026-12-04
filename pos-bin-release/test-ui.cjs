const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/ui-method.js','utf8');
async function fixture(){
 const calls=[],ctx={S:{orders:[{id:42},{id:43}],ordersRequestSeq:9},navigator:{onLine:true},JSON,Error,console};
 ctx.el=(tag,props={},kids=[])=>({tag,props,kids,disabled:false,textContent:''});
 ctx.orderCustomerName=()=>'<Customer>';ctx.fmt=()=>'N$125.00';ctx.openModal=(title,body)=>{ctx.modal={title,body};};
 ctx.showOrderDetail=o=>calls.push(['keep',o.id]);ctx.closeModal=()=>calls.push(['close']);ctx.redraw=()=>calls.push(['redraw']);ctx.fetchOrders=o=>calls.push(['refresh',o]);ctx.toast=(s,t)=>calls.push(['toast',s,t]);
 ctx.api=(path,opts)=>{if(path==='/order-bin-status')return Promise.resolve({ok:true,ready:true});calls.push(['api',path,opts]);return Promise.resolve(ctx.result??{ok:true,status:'trash',live_orders:'trash'});};
 vm.createContext(ctx);vm.runInContext(source,ctx);ctx.showDeleteOrderModal({id:42,number:'42',total:125});
 await new Promise(r=>setImmediate(r));
 const actions=ctx.modal.body.kids.at(-1).kids;
 return {ctx,calls,keep:actions[0],remove:actions[1],error:ctx.modal.body.kids[3]};
}
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
 let f=await fixture();assert.match(f.ctx.modal.title,/#42/);f.keep.props.onClick();assert.equal(f.calls[0][0],'keep');assert(!f.calls.some(c=>c[0]==='api'));
 f=await fixture();f.ctx.navigator.onLine=false;f.remove.props.onClick();assert(!f.calls.some(c=>c[0]==='api'));assert.match(f.error.textContent,/internet/);
 f=await fixture();f.remove.props.onClick();f.remove.props.onClick();await flush();assert.equal(f.calls.filter(c=>c[0]==='api').length,1);assert.equal(f.calls.find(c=>c[0]==='api')[1],'/orders/42/trash');assert.equal(JSON.parse(f.calls.find(c=>c[0]==='api')[2].body).confirm_order_id,42);assert.equal(f.ctx.S.orders.length,1);assert.equal(f.ctx.S.orders[0].id,43);assert.equal(f.ctx.S.orderBinEpoch,1);assert.equal(f.ctx.S.ordersRequestSeq,10);assert(f.calls.some(c=>c[0]==='refresh'));
 f=await fixture();f.ctx.api=()=>Promise.reject(new Error('Portal unavailable'));f.remove.props.onClick();await flush();assert.equal(f.ctx.S.orders.length,2);assert.equal(f.remove.disabled,false);assert.match(f.error.textContent,/Portal unavailable/);
 f=await fixture();f.ctx.result={ok:true,status:'trash'};f.remove.props.onClick();await flush();assert.equal(f.ctx.S.orders.length,2);assert.match(f.error.textContent,/not confirmed/);
 console.log('PASS UI: confirmation, cancel, offline, repeat clicks, matching order ID, confirmed two-system deletion, refresh, error recovery');
})();

