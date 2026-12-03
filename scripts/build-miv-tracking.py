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
patch('.htaccess',[('bootstrap|schema|setup-key|ai-config','bootstrap|schema|setup-key|ai-config|tracking-store')])
with (app/'.htaccess').open('a',encoding='utf-8') as ht:
    ht.write('\n# Short public shipment tracking URL; preserve the old PHP endpoint.\nRewriteEngine On\nRewriteRule ^tracking/?$ track.php [L]\n')
for p in overlay.rglob('*'):
    if p.is_file():
        target=app/p.relative_to(overlay);target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,target)
print('MIV shipment tracking integrated with existing invoice screens')
