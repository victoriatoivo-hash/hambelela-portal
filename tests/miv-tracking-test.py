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
        invoice={'issued_on':'2026-01-01','customer':'Private Name '+str(id),'phone':'PRIVATEPHONE','total_cents':50000,'bank':{'account_number':'PRIVATEBANK'}}
        db.execute('INSERT INTO miv_invoices VALUES(?,?,?,?,?)',(id,owner,str(id),None,json.dumps(invoice)))
    db.commit();db.close()
    router=d/'router.php';router.write_text("""<?php $_SERVER['HTTPS']='on';$p=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);if($p==='/')$p='/index.php';if(!str_ends_with($p,'.php'))return false;require __DIR__.'/public'.$p;""")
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
        assert post(1,'update',parcel_id=pid,version=ver,stage='ordered',day=today,note='')[0]==422
        assert post(1,'pay',version=1,total=50000,basis='manual',paid_on=today,payment_note='')[0]==422
        assert post(1,'pay',version=1,total=50000,basis='manual',paid_on=today,payment_note='Private bank reference',verified='yes')[0]==303
        def update(photo=None,**fields):
            pid,ver=parcel();return post(1,'update',photo=photo,parcel_id=pid,version=ver,day=today,note=fields.pop('note',''),**fields)
        assert update(stage='ordered')[0]==303
        assert update(stage='scheduled',ship_on='2027-01-01',eta_sa='2027-01-12',eta_na='2027-01-20')[0]==303
        assert update(kind='eta',eta_sa='2027-01-14')[0]==422
        assert update(kind='eta',eta_sa='2027-01-14',note='Supplier delay')[0]==303
        assert update(stage='shipped',photo=b'not an image')[0]==422
        image=subprocess.check_output(['php','-r','$im=imagecreatetruecolor(10,10);imagepng($im);'])
        assert update(stage='shipped',photo=image)[0]==303
        assert update(stage='transit_sa')[0]==303
        assert update(kind='delay',note='Transport delay')[0]==303
        assert update(kind='resume',note='Transport resumed')[0]==303
        assert post(1,'parcel',label='Parcel 2')[0]==303
        assert post(1,'update',parcel_id=pid,version=ver,day=today,stage='arrived_sa',note='')[0]==422
        status,body,h=req('/track.php');guest=h.get('Set-Cookie').split(';')[0];csrf=re.search(rb'name="csrf" value="([^"]+)',body)[1].decode()
        assert req('/track.php',{'csrf':csrf,'number':'MIV-INV-2026-000001','code':secret2},guest)[0]==404
        assert req('/track.php',{'csrf':csrf,'number':'MIV-INV-2026-000001','code':secret},guest)[0]==303
        status,body,_=req('/track.php',cookie=guest)
        assert status==200 and b'In transit to South Africa' in body and b'14 Jan 2027' in body and b'Parcel 2' in body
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
        assert b'Find your shipment' in req('/track.php',cookie=guest)[1]
        assert db.execute('SELECT COUNT(*) FROM miv_invoices').fetchone()[0]==3
        assert db.execute('SELECT COUNT(*) FROM miv_tracking_events').fetchone()[0]==16
        db.close()
        print('MIV tracking HTTP tests passed: payment, all stages, revised dates, photos, delays, parcels, access boundaries and link rotation')
    except Exception:
        log.flush();print((d/'server.log').read_text()[-6000:]);raise
    finally:proc.terminate();proc.wait(timeout=10);log.close()
