'use strict'
const wave=/*wave*/, budgetColors=/*palette*/
function barcode(code){
 const glyphs={'*':0x94,'-':0x85,M:0x142,I:0x4c,V:0xc1,'0':0x34,'1':0x121,'2':0x61,'3':0x160,'4':0x31,'5':0x130,'6':0x70,'7':0x25,'8':0x124,'9':0x64}
 let x=8,lines=''
 for(const c of '*'+code+'*'){
  for(let k=8;k>=0;k--){
   const w=glyphs[c]&(1<<k)?2.4:1
   if(k%2===0)lines+='M'+x.toFixed(1)+' 0h'+w+'v34h-'+w+'z'
   x+=w
  }
  x+=1
 }
 return `<svg aria-hidden="true" class="barcode" preserveAspectRatio="none" viewBox="0 0 ${x+8} 34"><path fill="currentColor" d="${lines}"/></svg>`
}
function boarding(b){
 const dep=b?.departure
 return `<section class="boarding ${b?'':'blank'}"><div class="boardingCore">${wave}<div class="art">${$('#art').innerHTML}</div>
 <div class="flightCopy"><div class="eyebrow">${I('PlaneTakeoff')} Next departure</div>
 ${b?`<h2>Guangzhou ${I('ArrowRight')} Windhoek</h2><div class="flightMeta">${date(dep)} · ${dep.slice(11,16)} <i></i> ${members(b).length} parcels <i></i> ${kg(sum(members(b),x=>x.p.weight))}</div>
 ${btn('go:batch/'+b.id,'View shipment '+I('ArrowRight'),'','btn dark')}`:`<h2>Plan a shipment</h2><div class="flightMeta">Group the next parcels leaving China</div>${btn('batchForm','New shipment','Plus','btn dark')}`}</div></div>
 ${b?`<div class="stub"><div class="eyebrow">Shipment no.</div><strong>${b.id}</strong>${barcode(b.id)}<div class="between"><b>CAN</b>${I('Plane')}<b>WDH</b></div></div>`:''}</section>`
}
function ring(rows,label,financial=false){
 const total=sum(rows,r=>r[1])
 let angle=0
 const ranges=rows.flatMap(([name,n,color])=>{
  if(!n)return []
  const a=angle;angle+=n/total*360
  const gap=n/total<.02?0:1
  return [color+' '+a+'deg '+(angle-gap)+'deg','#fff '+(angle-gap)+'deg '+angle+'deg']
 })
 return `<div class="ringview ${financial?'financial':''}"><div class="donut" role="img" aria-label="${e(label)} · ${financial?money(total):total}" style="background:${total?'conic-gradient('+ranges.join(',')+')':'#eeedf0'}"><span><b>${financial?money(total):total}</b><small>${e(label)}</small></span></div>
 <div class="legend">${rows.map(([name,n,color,to])=>{
  const content=`<i style="background:${color}"></i><span class="grow">${e(name)}</span><b>${financial?money(n):n}</b><span class="percent">${total?(n/total*100).toFixed(1):0}%</span>`
  return to?btn('go:'+to,content,'','row legendItem'):'<div class="row legendItem">'+content+'</div>'
 }).join('')}</div></div>`
}
function locationChart(rows){
 const list=rows.filter(x=>!['done','waiting'].includes(x.zone))
 const groups=[['china',2],['transit',1],['sa',0],['na',3]]
 const wait=rows.filter(x=>x.zone==='waiting').length
 return ring(groups.map(([zone,col])=>[zones[zone],list.filter(x=>x.zone===zone).length,budgetColors[col],'shipments/'+zone]),'Parcels')+
 (wait?'<div class="pad">'+link('go:shipments/waiting',wait+' awaiting confirmation')+'</div>':'')
}
function stageRoute(s){
 const stops=[['CAN','Guangzhou',0],['JNB','Johannesburg',2],['WDH','Windhoek',4]]
 return `<div class="journey" aria-label="Guangzhou via Johannesburg to Windhoek">${stops.map(([code,name,i],j)=>`${j?`<div class="leg ${s>=i?'passed':s===i-1?'mid':''}">${s===i-1?I('Plane'):''}</div>`:''}<div class="stop ${s>=i?'on':''}"><b>${code}</b><small>${name}</small></div>`).join('')}</div>`
}
function shelfMeter(p){
 const na=stage(p)>=4, free=na?db.naFree:db.cnFree, elapsed=age(p,na), used=free?Math.min(100,elapsed/free*100):100
 if(!db.configured||!["China","Namibia"].includes(place(p)))return ''
 return `<div class="dayScale"><div class="between"><span>Free storage</span><b>${elapsed>free?(elapsed-free)+(elapsed-free===1?' billable day':' billable days'):(free-elapsed)+(free-elapsed===1?' day left':' days left')}</b></div><div class="track"><div style="width:${used}%;background:${elapsed>free?'#e78355':used>=80?'#edaf27':'#279988'}"></div></div></div>`
}
function orderStrip(){
 const list=[['open','Open quotes','FileText',o=>!o.invoice],['payment','Payment due','Wallet',o=>o.invoice&&balance(o)>0],['paid','Paid','Check',o=>funded(o)&&balance(o)<=0&&!complete(o)],['done','Completed','PackageCheck',complete]]
 return `<div class="orderStrip">${list.map(([url,label,i,fn],k)=>btn('go:orders/'+url,ico(i)+`<div class="grow">${label}</div><b>${db.orders.filter(fn).length}</b>`,'','row tile'+k)).join('')}</div>`
}
function warehouseStrip(){
 const a=all(),groups=[['China','china','Guangzhou',db.cnFree],['Namibia','na','Windhoek',db.naFree]]
 return `<div class="warehouseStrip">${groups.map(([zone,url,city,free],k)=>{
 const count=shipmentRows().filter(x=>x.zone===url).length
 const rows=a.filter(x=>place(x.p)===zone),n=rows.filter(x=>age(x.p,!!k)>free).length
 return btn('go:warehouse/'+url,wave+`<div class="between"><div class="eyebrow">${I('Warehouse')} ${zone}</div>${I('ArrowUpRight')}</div><h2>${city}</h2><div class="row"><b>${count} parcels</b>${count===rows.length?'<span>·</span>'+kg(sum(rows,x=>x.p.weight)):''}<span class="lateTotal">${db.configured?n+" past free storage":""}</span></div>`,'','depot tile'+(k?3:0))
 }).join('')}</div>`
}
let budgetMode='actual'
function budgetColumns(total,income,spend,budget){
 const planned=budgetMode==='planned'
 const cats=Object.entries(db.limits)
 const max=Math.max(1,...cats.flatMap(([name,n])=>[n*100,total(name)]))
 const col=(k,title,body)=>`<section class="column"><div class="colHead"><small>0${k} / ${['OVERVIEW','SPENDING','REPORT'][k-1]}</small><h2>${title}</h2></div>${body}</section>`
 const summary=`<div class="balanceCard">${wave}<span>${budget>=spend?'Still to spend':'Over budget'}</span><b>${money(Math.abs(budget-spend))}</b><footer class="between">MIV MONEY <span>NAD</span></footer></div>
 <div class="pair">${[['Expenses',spend,'Wallet','expense'],['Income',income,'Banknote','income']].map(([name,n,ic,k],i)=>btn('movement:'+k,ico(ic)+`<span>${name}</span><b>${money(n)}</b><small>＋ Add ${k}</small>`,'','tile'+(1-i))).join('')}</div>
 <div class="card pad"><h3 class="gap">Category totals</h3>${cats.map(([name,n],i)=>`<div class="category row">${ico(['Plane','ShoppingBag','Boxes'][i],['blue','honey','lilac'][i])}<span class="grow">${name}</span><b>${money(total(name))}</b></div>`).join('')}</div>`
 const mix=`<div class="card pad">${sel('Show breakdown','chart',budgetMode,[['actual','Actual spending'],['planned','Planned spending']])}${ring(cats.map(([k,n],i)=>[k,planned?n*100:total(k),budgetColors[i]]),planned?'Planned':'Spent',true)}</div>`
 const plan=`<div class="card pad"><div class="between gap"><h3>Monthly limits</h3>${btn('limits','Edit budget','Pencil','link')}</div><div class="key row"><i></i>Planned <i></i>Actual</div>${cats.map(([k,n])=>{
 const v=total(k);return `<div class="barPair"><div class="between"><b>${k}</b><small>${money(v)} of ${money(n*100)}</small></div><div class="track"><div style="width:${100*n*100/max}%"></div></div><div class="track"><div style="width:${v/max*100}%"></div></div></div>`
 }).join('')}</div><div class="tile0 net">${wave}<span class="eyebrow">Net cash flow</span><b>${money(income-spend)}</b>${link('go:reports','View report')}</div>`
 return `<div class="budgetGrid">${col(1,'My wallet',summary)}${col(2,'Spending mix',mix)}${col(3,'Plan vs actual',plan)}</div>`
}
