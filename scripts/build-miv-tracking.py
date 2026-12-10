"""Integrate shipment tracking after extracting standalone/miv-bundle.json."""
from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[1]
app=root/'standalone/miv'
overlay=root/'standalone/miv-tracking'
def patch(path,changes):
    p=app/path
    text=p.read_text()
    for old,new in changes:
        if text.count(old)!=1:
            raise RuntimeError(f"Unexpected MIV source baseline in {path}: {old[:80]}")
        text=text.replace(old,new,1)
    p.write_text(text)
patch('index.php',[
    ('<button data-tab="orders">Orders & Payments</button>','<a class="miv-tracking-tab" href="/shipments.php">Shipments</a>\n    <button data-tab="orders">Orders & Payments</button>'),
    ('<div class="account-bar"><b>MIV Shipping</b>','<div class="account-bar"><b>MIV Shipping</b><a class="miv-btn miv-btn-secondary miv-track-shortcut" href="/shipments.php">Shipments</a>'),
    ('<button id="invoiceEdit" type="button" class="miv-btn miv-btn-secondary">Edit Invoice</button>','<button id="invoiceEdit" type="button" class="miv-btn miv-btn-secondary">Edit Invoice</button><a id="invoiceShipment" href="/shipments.php" class="miv-btn miv-btn-secondary">Manage Shipment</a>'),
    ('<style>body{margin:0;background:#f4f6f7;','<link rel="stylesheet" href="/assets/css/miv-tracking.css?v=20261201-mobile2"><style>body{margin:0;background:#f4f6f7;')])
patch('assets/js/miv-shipping.js',[
    ('<button type="button" class="miv-btn miv-btn-secondary" data-edit-invoice="${i.id}">Edit</button>','<button type="button" class="miv-btn miv-btn-secondary" data-edit-invoice="${i.id}">Edit</button><a class="miv-btn miv-btn-secondary" href="/shipments.php?id=${Number(i.id)}">Manage Shipment</a>'),
    (" issuedInvoice=i;$('#invNumber').textContent=i.number;"," issuedInvoice=i;if($('#invoiceShipment'))$('#invoiceShipment').href='/shipments.php?id='+Number(i.id);$('#invNumber').textContent=i.number;")])
patch('index.php',[
    ('<title>MIV Shipping</title>', '<title>CHIN Shipping</title><script>if(!location.hash &amp;&amp; !location.search)location.replace("/planner.php")</script>'.replace('&amp;','&')),
    ('<b>MIV Shipping</b>','<a class="miv-btn miv-btn-ghost" href="/planner.php">My orders</a>'),
    ('v=20261201-mobile2','v=20261210-planner')])
patch('assets/js/miv-shipping.js',[
    ("$('#convertInvoice').onclick=()=>invoiceFromQuote(modalQuote());","$('#convertInvoice').onclick=()=>{const q=saveQuote();if(q)invoiceFromQuote(q)};"),
    ("$('#addItem').onclick=()=>{itemRow();captureWorkspace()}","$('#addItem').onclick=()=>{itemRow();const row=$$('.miv-item').at(-1);$('#items').prepend(row);row.querySelector('.i-name').focus();update();captureWorkspace()}"),
    ("const r=$$('.miv-item').at(-1),d=extracted","const r=$$('.miv-item')[0],d=extracted"),
    ("loadSettings();if(!restoreDraft())itemRow();update();route();", """loadSettings();if(!restoreDraft())itemRow();update();route();
const deepLink=new URLSearchParams(location.search);
if(deepLink.has('invoice')||deepLink.has('edit_invoice'))loadInvoices().then(ok=>{
 const row=invoiceRows.find(i=>i.id===Number(deepLink.get('edit_invoice')||deepLink.get('invoice')));
 if(ok&&row){if(deepLink.has('edit_invoice'))editInvoice(row);else openInvoice(row)}
});
if(deepLink.has('quote'))(async()=>{if(accountId)await syncShipping();const row=quotes().find(q=>q.id===deepLink.get('quote'));if(row)loadQuote(row)})();""")])
patch('api.php',[
    ("    if($type!==null) $invoice['service_type']=$type;", """    if(isset($input['pricing_snapshot'])){
        $snapshot=$input['pricing_snapshot'];
        if(!is_array($snapshot)||!is_array($snapshot['items']??null)||count($snapshot['items'])!==count($clean)||!is_array($snapshot['rates']??null)||strlen(json_encode($snapshot))>150000)miv_api_json(400,['ok'=>false,'message'=>'Invalid calculator inputs.']);
        $invoice['pricing_snapshot']=$snapshot;
    }
    if($type!==null) $invoice['service_type']=$type;""")])
patch('.htaccess',[('bootstrap|schema|setup-key|ai-config','bootstrap|schema|setup-key|ai-config|tracking-store')])
with (app/'.htaccess').open('a',encoding='utf-8') as ht:
    ht.write('\n# Short public shipment tracking URL; preserve the old PHP endpoint.\nRewriteEngine On\nRewriteRule ^tracking/?$ track.php [L]\n')
for p in overlay.rglob('*'):
    if p.is_file():
        target=app/p.relative_to(overlay);target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,target)
print('MIV shipment tracking integrated with existing invoice screens')
