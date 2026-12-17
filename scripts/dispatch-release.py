"""Publish the verified delivery review delta and retain server line endings."""
import ftplib, hashlib, io, os, socket, ssl, subprocess, time
from pathlib import Path

FILES = {
    'shared/delivery/OrderDispatchReview.php': (None,
        'd18fa7c4bec867f55259946de457b3ddecae71384e6f4844ff24f90a8c8ee1be'),
    'shared/delivery/OrderBalanceAdapter.php': ('c244f637c9c6a551d17d1e72e8d03d0a84fdc305e887ba0ffb4a9c00cfc83810',
        '911a221ba3eb4e1646841dc3b448237343f7fcb9ab44dffd4a0292965ac138d3'),
    'shared/delivery/WooShippingSource.php': ('02ce14b9b4e2901507ce1f96a4d41647f33ad6dbd3f16598f0ca2b8e651ddf86',
        'a45b81caa40f111432a96688cd6efe504eca2cf1a37e1b0fccbb6967f3f644e9'),
    'shared/delivery/OrderDeliveryTracking.php': ('6c7858920309b2e99dd8a881438973ae1fe2cd2bd79285cf0f2a7394a876a463',
        '31672044518a9fa731adb2d3db9163dffb4b530a1047f99171b8124caf46d811'),
    'shared/delivery/DriverAssignments.php': ('30bd0668ad75f09ef8a412667275baef4af1dc8439636a12394f939cd4192941',
        'aaa8d3c3521358daf5e602ebcfc4949344a8295417a90f8beb406160fc899b30'),
    'shared/delivery/DeliveryService.php': ('fbf279c99612a0692fb0634055ec9e710da8fc3a293decd2804d2ff4af5162f2',
        '05f3057a5d14ae60b538f80dfbf0f9e4b09674e4743dd57b8718ef7abb266e0a'),
    'shared/delivery/CoreApi.php': ('aaf6ce3109ea2719e9ec55591de0a2488ef62d73d212f816a1517545fa27d180',
        'd74d9abfaaf668838aa67f4fe0830ff46c8e82565ada6b90c11e5b091e293ff7'),
    'apps/delivery/order-collection.php': ('467e9c77554723b15b0b89946f56246d17d0b5bb47d78e4f4bf88d4a2dd5ff7e',
        'f08a85fd2e842fc06f86e5c38d31b9842219b22972cdfd3c3fb5295914bfcca8'),
    'assets/js/order-delivery-panel.js': ('690d2751aa199c251a67d1c3ee747a7d8516003a6016bc5849ef371d4d3d4f4f',
        '63286455ae2e6213bc768972a5a63b581499d35b4869fbc2397ed3282d88d8bd'),
    'assets/js/order-collection-ui.js': ('8bf90337a24b838bd5d33d7da92a0ce37f9993707ee85c12e95f8a70686261ad',
        'ca111a20e4874effc77281567a09b7301bc61f3a1b8e08a4a0f5dc250dd4cc7c'),
    'assets/js/orders-board.js': ('4b95a671c00a51044303161d462cd160da167d26b9c4c1151868855d1f0b4343',
        'c5a545c93a516fb761410899182756deb592aaee23055734e35a5329c1b00192'),
}

def digest(b):
    return hashlib.sha256(b.replace(b'\r\n',b'\n')).hexdigest()
def read(ftp,path):
    out=io.BytesIO()
    try: ftp.retrbinary('RETR '+path,out.write)
    except ftplib.error_perm as err:
        if str(err).startswith('550'):return None
        raise
    return out.getvalue()

def replace(ftp,path,old,new):
    if new is None:
        if read(ftp,path)!=old:raise RuntimeError('Concurrent change '+path)
        ftp.delete(path)
        return
    stage=str(Path(path).with_name('.dispatch-'+os.urandom(12).hex()+Path(path).suffix))
    try:
        ftp.storbinary('STOR '+stage,io.BytesIO(new))
        if read(ftp,stage)!=new or read(ftp,path)!=old: raise RuntimeError('Staging mismatch '+path)
        ftp.rename(stage,path)
    finally:
        try: ftp.delete(stage)
        except ftplib.error_perm as err:
            if not str(err).startswith('550'): raise

def release(ftp):
    old, target = {}, {}
    for path,(before,after) in FILES.items():
        current=read(ftp,path)
        data=Path(path).read_bytes().replace(b'\r\n',b'\n')
        if digest(data)!=after:
            raise RuntimeError('Unexpected local revision: '+path)
        if current is None and before is None:
            if Path(path).name in {Path(p).name for p in ftp.nlst(str(Path(path).parent))}:
                raise RuntimeError('Cannot verify existing file: '+path)
        elif current is None or digest(current) not in (before,after):
            raise RuntimeError('Unexpected live revision: '+path)
        old[path]=current
        target[path]=data.replace(b'\n',b'\r\n') if current and b'\r\n' in current else data
    attempted=[]
    try:
        for path,data in target.items():
            if old[path]!=data:
                attempted.append(path)
                replace(ftp,path,old[path],data)
            if read(ftp,path)!=data:
                raise RuntimeError('Readback mismatch: '+path)
            print('Verified production file',path,flush=True)
        for path,(_,expected) in FILES.items():
            if path.endswith('.js'):
                url='https://portal.hambelelaorganic.com/'+path+'?v=20261217-order-review1'
                body=subprocess.check_output(['curl','--retry','2','--max-time','18','-fsS',url])
                if digest(body)!=expected:
                    raise RuntimeError('HTTP readback mismatch: '+path)
                print('Verified HTTP',path,flush=True)
    except Exception:
        failed=[]
        for path in reversed(attempted):
            # Retain the helper if a consumer might still be deployed.
            if failed and path.endswith('/OrderDispatchReview.php'):
                break
            try:
                current=read(ftp,path)
                if current==target[path]:
                    replace(ftp,path,current,old[path])
                if read(ftp,path)!=old[path]:
                    raise RuntimeError('Concurrent change')
                print('Restored',path,flush=True)
            except Exception:
                failed.append(path)
        if failed:
            raise RuntimeError('Check restoration of '+', '.join(failed))
        raise
    print('Verified delivery review release')

if __name__=='__main__':
    host=os.environ['FTP_SERVER']
    canonical='s11745.sgp1.stableserver.net'
    if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):host=canonical
    for attempt in range(3):
        try:
            ftp=ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=30)
            ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD'])
            ftp.prot_p()
            break
        except (OSError,ftplib.error_temp):
            if attempt==2:raise
            time.sleep(5)
    with ftp:release(ftp)
