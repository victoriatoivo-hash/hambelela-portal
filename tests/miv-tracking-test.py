import json,pathlib,tempfile,shutil,subprocess,urllib.request,urllib.error,urllib.parse,re,time,sqlite3
root=pathlib.Path('standalone/miv')
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**k):return None
with tempfile.TemporaryDirectory() as d:
    d=pathlib.Path(d);app=d/'public';shutil.copytree(root,app)
    private=d/'.miv-shipping-private';private.mkdir();(private/'installed').write_text('1')
    db=sqlite3.connect(private/'miv.sqlite')
    db.executescript('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,password_hash TEXT); CREATE TABLE miv_invoices(id INTEGER PRIMARY KEY,owner_id INTEGER,request_id TEXT,source_reference TEXT,invoice_json TEXT);')
    for id,owner in [(1,1),(2,1),(3,2)]:
        invoice={'issued_on':'2026-01-01','customer':'Private Name '+str(id),'phone':'PRIVATEPHONE','total_cents':50000,'bank':{'account_number':'PRIVATEBANK'},'items':[{'name':'Scale' if id==1 else 'Other item','quantity':2},{'name':'Bottles' if id==1 else 'Other bottles','quantity':5}]}
        db.execute('INSERT INTO miv_invoices VALUES(?,?,?,?,?)',(id,owner,str(id),None,json.dumps(invoice)))
    db.commit();db.close()
    router=d/'router.php';router.write_text("""<?php $_SERVER['HTTPS']='on';$p=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);if($p==='/')$p='/index.php';if($p==='/tracking'||$p==='/tracking/')$p='/track.php';if(!str_ends_with($p,'.php'))return false;require __DIR__.'/public'.$p;""")
    (app/'fixture.php').write_text("""<?php require __DIR__.'/bootstrap.php';$_SESSION['miv_user']=['id'=>(int)($_GET['owner']??1),'name'=>'Fixture'];echo csrf();""")
    log=open(d/'server.log','w');proc=subprocess.Popen(['php','-S','127.0.0.1:18841','-t',str(app),str(router)],stdout=log,stderr=log)
    def req(path,data=None,cookie='',photo=None):
        headers={'Cookie':cookie}
        if photo is not None:
            boundary='MivTrackingTestBoundary'
            chunks=[]
            for key,value in data.items():
                chunks.append(('--'+boundary+'\r\nContent-Disposition: form-data; name="'+key+'"\r\n\r\n'+str(value)+'\r\n').encode())
            chunks.append(('--'+boundary+'\r\nContent-Disposition: form-data; name="photos[]"; filename="shipment.png"\r\nContent-Type: image/png\r\n\r\n').encode()+photo+b'\r\n')
            chunks.append(('--'+boundary+'--\r\n').encode())
            payload=b''.join(chunks);headers['Content-Type']='multipart/form-data; boundary='+boundary
        else:payload=None if data is None else urllib.parse.urlencode(data).encode()
        r=urllib.request.Request('http://127.0.0.1:18841'+path,data=payload,headers=headers)
        try:res=urllib.request.build_opener(NoRedirect()).open(r,timeout=8)
        except urllib.error.HTTPError as e:res=e
        with res:return res.code,res.read(),res.headers
    try:
        for _ in range(40):
            try:status,token,h=req('/fixture.php');break
            except OSError:time.sleep(.1)
        token=token.decode();admin=h.get('Set-Cookie').split(';')[0]
        def post(id,action,photo=None,**fields):return req('/shipments.php?id='+str(id),{'csrf':token,'invoice_id':id,'action':action,**fields},admin,photo)
        assert req('/shipments.php?id=3',cookie=admin)[0]==404
        assert req('/shipments.php')[0]==302
        assert post(1,'enable')[0]==303
        assert post(2,'enable')[0]==303
        status,body,_=req('/shipments.php?id=1',cookie=admin);assert status==200
        secret=re.search(rb'MIV-INV-2026-000001\.([a-f0-9]{64})',body)[1].decode()
        secret2=re.search(rb'MIV-INV-2026-000002\.([a-f0-9]{64})',req('/shipments.php?id=2',cookie=admin)[1])[1].decode()
        db=sqlite3.connect(private/'miv.sqlite')
        def parcel():return db.execute('SELECT id,version FROM miv_tracking_parcels WHERE invoice_id=1 ORDER BY id').fetchone()
        pid,ver=parcel();today=subprocess.check_output(['php','-r',"date_default_timezone_set('Africa/Windhoek');echo date('Y-m-d');"]).decode()
        import datetime
        yesterday=(datetime.date.fromisoformat(today)-datetime.timedelta(days=1)).isoformat()
        assert post(1,'update',parcel_id=pid,version=ver,stage='ordered',day=today,note='')[0]==422
        assert post(1,'pay',version=1,total=50000,basis='manual',paid_on=today,payment_note='')[0]==422
        assert post(1,'pay',version=1,total=50000,basis='manual',paid_on=yesterday,payment_note='Private bank reference',verified='yes')[0]==303
        def update(photo=None,**fields):
            pid,ver=parcel();return post(1,'update',photo=photo,parcel_id=pid,version=ver,day=fields.pop('day',today),note=fields.pop('note',''),**fields)
        assert update(stage='ordered',day=yesterday)[0]==303
        status,body,_=req('/shipments.php?id=1',cookie=admin)
        keys=re.findall(rb'name="line_key" value="([a-f0-9]{64})"',body)
        assert len(keys)==2 and b'Confirm received at China depot' in body
        k1,k2=[k.decode() for k in keys]
        def receive(key,qty,before,**kw):return post(1,'receive_item',line_key=key,quantity=qty,received_before=before,received_on=kw.pop('day',today),note=kw.pop('note',''),**kw)
        assert receive(k1,3,0)[0]==422
        assert receive(k1,1,0,day=yesterday)[0]==303
        assert receive(k1,1,0)[0]==422
        assert receive(k1,1,1)[0]==303
        assert receive(k2,2,0,note='PRIVATE RECEIPT NOTE')[0]==303
        assert receive(k2,4,2)[0]==422
        assert post(1,'receive_item',line_key=k2,quantity=1,received_before=2,received_on='2099-01-01')[0]==422
        def allocate(first,second):
            pid,ver=parcel();return post(1,'allocate_items',parcel_id=pid,version=ver,**{'allocation['+k1+']':first,'allocation['+k2+']':second})
        assert allocate(2,3)[0]==422
        assert allocate(2,2)[0]==303
        assert update(stage='scheduled',ship_on='2027-01-01',eta_sa='2027-01-12',eta_na='2027-01-20')[0]==303
        assert update(kind='eta',eta_sa='2027-01-14')[0]==422
        assert update(kind='eta',eta_sa='2027-01-14',note='Supplier delay')[0]==303
        assert update(stage='shipped',photo=b'not an image')[0]==422
        image=subprocess.check_output(['php','-r','$im=imagecreatetruecolor(10,10);imagepng($im);'])
        assert update(stage='shipped',photo=image)[0]==422
        assert update(stage='shipped',photo=image,note='Partial shipment, remaining bottles awaiting depot')[0]==303
        assert allocate(1,1)[0]==422
        assert receive(k2,3,2)[0]==303
        assert update(stage='transit_sa')[0]==303
        assert update(kind='delay',note='Transport delay')[0]==303
        assert update(kind='resume',note='Transport resumed')[0]==303
        assert post(1,'parcel',label='Parcel 2')[0]==303
        assert post(1,'update',parcel_id=pid,version=ver,day=today,stage='arrived_sa',note='')[0]==422
        status,body,h=req('/tracking');guest=h.get('Set-Cookie').split(';')[0];csrf=re.search(rb'name="csrf" value="([^"]+)',body)[1].decode()
        assert b'Parcel tracking' in body and b'name="code"' not in body
        assert req('/tracking',{'csrf':csrf,'number':'MIV-INV-2026-000001'},guest)[0]==303
        status,body,_=req('/tracking',cookie=guest)
        assert status==200 and b'Received at China depot' in body and b'Scale' in body and b'Bottles' in body and b'Order placed' in body
        assert all(x not in body for x in [b'Awaiting depot confirmation',b'Not confirmed',b'2 of 2 invoice lines fully received',b'Items in this parcel',b'Parcel 2'])
        assert b'PRIVATE RECEIPT NOTE' not in body and b'Partial shipment, remaining bottles awaiting depot' not in body and b'Private Name' not in body and b'PRIVATEPHONE' not in body and b'PRIVATEBANK' not in body
        assert req('/track.php?photo=1',cookie=guest)[0]==404
        assert req('/tracking',{'csrf':csrf,'number':'MIV-INV-2026-000003'},guest)[0]==404
        assert req('/tracking',{'csrf':csrf,'number':'MIV-INV-2026-000002'},guest)[0]==303
        assert b'Scale' not in req('/tracking',cookie=guest)[1]
        assert req('/track.php',{'csrf':csrf,'number':'MIV-INV-2026-000001','code':secret2},guest)[0]==404
        assert req('/track.php',{'csrf':csrf,'number':'MIV-INV-2026-000001','code':secret},guest)[0]==303
        status,body,_=req('/track.php',cookie=guest)
        assert status==200 and b'In transit to South Africa' in body and b'14 Jan 2027' in body and b'Parcel 2' not in body
        assert all(x.encode() not in body for x in ['PRIVATEPHONE','PRIVATEBANK','Private Name','Private bank reference',secret,secret2])
        assert req('/track.php?photo=1')[0]==404
        status,photo,h=req('/track.php?photo=1',cookie=guest);assert status==200 and h.get_content_type()=='image/jpeg' and photo[:2]==b'\xff\xd8'
        assert req('/shipments.php?id=2&photo=1',cookie=admin)[0]==404
        assert req('/track.php',{'csrf':csrf,'number':'MIV-INV-2026-000002','code':secret2},guest)[0]==303
        assert req('/track.php?photo=1',cookie=guest)[0]==404
        assert req('/track.php',{'csrf':csrf,'number':'MIV-INV-2026-000001','code':secret},guest)[0]==303
        for stage in ['arrived_sa','collected_sa','transit_na','border','cleared','transit_depot','depot_collection','ready','completed']:
            assert update(stage=stage)[0]==303,stage
        assert b'Handed over to customer' in req('/track.php',cookie=guest)[1]
        assert post(1,'rotate')[0]==303
        status,body,_=req('/track.php',cookie=guest)
        assert status==200 and b'id="mtLookup" ' in body and b'SHIPMENT REFERENCE' not in body
        assert req('/track.php?photo=1',cookie=guest)[0]==404
        assert req('/tracking',{'csrf':csrf,'number':'MIV-INV-2026-000001'},guest)[0]==303
        assert b'SHIPMENT REFERENCE' in req('/tracking',cookie=guest)[1]
        assert db.execute('SELECT COUNT(*) FROM miv_invoices').fetchone()[0]==3
        assert db.execute('SELECT COUNT(*) FROM miv_tracking_events').fetchone()[0]==16
        assert db.execute('SELECT SUM(qty) FROM miv_tracking_item_receipts WHERE invoice_id=1').fetchone()[0]==7
        assert db.execute('SELECT COUNT(DISTINCT received_on) FROM miv_tracking_item_receipts WHERE invoice_id=1').fetchone()[0]==2
        assert db.execute('SELECT SUM(qty) FROM miv_tracking_item_allocations').fetchone()[0]==4
        # A legacy shipment was already dispatched before tracking was introduced.
        oldday=(datetime.date.fromisoformat(today)-datetime.timedelta(days=7)).isoformat()
        depotday=(datetime.date.fromisoformat(today)-datetime.timedelta(days=5)).isoformat()
        shipday=(datetime.date.fromisoformat(today)-datetime.timedelta(days=3)).isoformat()
        moveday=(datetime.date.fromisoformat(today)-datetime.timedelta(days=2)).isoformat()
        assert post(2,'pay',version=1,total=50000,basis='manual',paid_on=oldday,payment_note='Verified old payment',verified='yes')[0]==303
        def parcel2():return db.execute('SELECT id,version FROM miv_tracking_parcels WHERE invoice_id=2').fetchone()
        p2,v2=parcel2()
        assert post(2,'amend_history',parcel_id=p2,version=v2,current_stage='transit_sa',verified='yes',note='Existing shipment',**{'milestone[ordered]':oldday,'milestone[shipped]':shipday,'milestone[transit_sa]':moveday})[0]==303
        status,body,_=req('/shipments.php?id=2',cookie=admin)
        assert b'Amend dates / add existing shipment history' in body
        legacykeys=[k.decode() for k in re.findall(rb'name="line_key" value="([a-f0-9]{64})"',body)]
        assert len(legacykeys)==2
        assert post(2,'receive_item',line_key=legacykeys[0],quantity=2,received_before=0,received_on=depotday,note='Verified depot receipt')[0]==303
        assert post(2,'receive_item',line_key=legacykeys[1],quantity=2,received_before=0,received_on=depotday)[0]==303
        p2,v2=parcel2()
        alloc={'allocation['+legacykeys[0]+']':2,'allocation['+legacykeys[1]+']':2}
        assert post(2,'historical_allocate',parcel_id=p2,version=v2,verified='yes',note='Verified courier contents',**alloc)[0]==303
        r2=db.execute('SELECT id FROM miv_tracking_item_receipts WHERE invoice_id=2 ORDER BY id LIMIT 1').fetchone()[0]
        assert post(2,'amend_receipt_date',receipt_id=r2,previous_day=depotday,received_on=today,note='Impossible after dispatch')[0]==422
        newdepot=(datetime.date.fromisoformat(depotday)+datetime.timedelta(days=1)).isoformat()
        assert post(2,'amend_receipt_date',receipt_id=r2,previous_day=depotday,received_on=newdepot,note='Correct supplier timestamp')[0]==303
        assert db.execute('SELECT old_day,new_day FROM miv_tracking_receipt_date_audit WHERE receipt_id=?',(r2,)).fetchone()==(depotday,newdepot)
        p2,v2=parcel2()
        assert post(2,'amend_history',parcel_id=p2,version=v2,current_stage='transit_sa',verified='yes',note='Impossible chronology',**{'milestone[ordered]':today,'milestone[shipped]':shipday,'milestone[transit_sa]':moveday})[0]==422
        assert post(2,'amend_history',parcel_id=p2,version=v2,current_stage='transit_sa',verified='yes',note='Correct order date',**{'milestone[ordered]':(datetime.date.fromisoformat(oldday)+datetime.timedelta(days=1)).isoformat()})[0]==303
        assert req('/tracking',{'csrf':csrf,'number':'MIV-INV-2026-000002'},guest)[0]==303
        status,body,_=req('/tracking',cookie=guest)
        assert status==200 and b'Order placed' in body and b'Received at China depot' in body and b'Shipped from China' in body and b'In transit to South Africa' in body
        assert b'Awaiting depot confirmation' not in body and b'Not confirmed' not in body and b'5 outstanding' not in body
        assert b'Correct supplier timestamp' not in body and b'Correct order date' not in body
        assert db.execute('SELECT COUNT(*) FROM miv_tracking_events WHERE parcel_id=? AND kind="history"',(p2,)).fetchone()[0]==2
        assert db.execute('SELECT SUM(qty) FROM miv_tracking_item_receipts WHERE invoice_id=2').fetchone()[0]==4
        # Customer-only, explicit warehouse proof; prior private media stays private.
        assert post(2,'warehouse_photo',photo=image,receipt_id=r2,day=today)[0]==422
        assert post(2,'warehouse_photo',photo=b'invalid',receipt_id=r2,day=today,publish='yes')[0]==422
        assert post(2,'warehouse_photo',existing_photo=1,receipt_id=r2,day=today,publish='yes')[0]==422
        assert post(2,'warehouse_photo',photo=image,receipt_id=r2,day=today,publish='yes')[0]==303
        wid=db.execute('SELECT id FROM miv_tracking_warehouse_photos WHERE invoice_id=2').fetchone()[0]
        assert post(2,'warehouse_photo',photo=image,receipt_id=r2,day=today,publish='yes')[0]==303
        assert db.execute('SELECT COUNT(*) FROM miv_tracking_warehouse_photos WHERE invoice_id=2').fetchone()[0]==1
        status,body,_=req('/tracking',cookie=guest)
        assert status==200 and b'Warehouse confirmation' in body and b'Open image' in body and b'Download image' in body
        assert body.find(b'Shipped from China',body.find(b'Tracking history'))<body.find(b'Warehouse confirmation')<body.find(b'Order placed',body.find(b'Tracking history'))
        url='/tracking?warehouse_photo='+str(wid)
        assert req(url)[0]==404
        status,photo,h=req(url,cookie=guest);assert status==200 and photo[:2]==b'\xff\xd8' and h.get_content_type()=='image/jpeg' and h['Content-Disposition'].startswith('inline')
        status,photo,h=req(url+'&download=1',cookie=guest);assert status==200 and h['Content-Disposition'].startswith('attachment')
        assert req('/track.php?photo=1',cookie=guest)[0]==404
        assert req('/tracking',{'csrf':csrf,'number':'MIV-INV-2026-000001'},guest)[0]==303
        assert req(url,cookie=guest)[0]==404
        assert req('/shipments.php?id=1&warehouse_photo='+str(wid),cookie=admin)[0]==404
        assert post(1,'warehouse_photo',existing_photo=1,receipt_id=0,day=yesterday,publish='yes')[0]==303
        general=db.execute('SELECT id FROM miv_tracking_warehouse_photos WHERE invoice_id=1').fetchone()[0]
        assert req('/tracking?warehouse_photo='+str(general),cookie=guest)[0]==200
        assert post(2,'warehouse_withdraw',warehouse_id=wid)[0]==303
        assert req('/tracking',{'csrf':csrf,'number':'MIV-INV-2026-000002'},guest)[0]==303
        assert req(url,cookie=guest)[0]==404
        assert b'Download image' not in req('/tracking',cookie=guest)[1]
        print('PASS: warehouse confirmation image placement, explicit consent, uploads and existing photos, open/download, invoice isolation, withdrawal and deduplication')
        db.close()
        print('MIV tracking HTTP tests passed: payment, all stages, revised dates, photos, delays, parcels, access boundaries and link rotation')
    except Exception:
        log.flush();print((d/'server.log').read_text()[-6000:]);raise
    finally:proc.terminate();proc.wait(timeout=10);log.close()
