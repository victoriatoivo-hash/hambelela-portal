"""Ship the reviewed changes only, preserving unrelated live portal releases."""
import ftplib, hashlib, io, os, socket, ssl, subprocess, tempfile, time, zipfile
from pathlib import Path

NEW = ['apps/operations/order-routing.php', 'apps/operations/courier-payments.php']
BASELINES = {
    'shared/notifications.php': '9d957b17a1fb1eb74ca74360b871b44384bc13fb6891493c1b2299cc18242c95',
    'assets/js/orders-board.js': '6a7cb1d80f7fdb3f0346ca33d60c29d3e4d56fcf983d73e01cd8173cfef462ef',
    'assets/js/portal.js': 'a513f26a9b46ce5301315d844a08aff01e77c13442841af8c87f52d9e1f70ce4',
    'apps/operations/operations.php': 'b2aec6987cdb60e0a4e67e413fcc852c3e8a44d6a1e488d52cbbece1ee2918aa',
    'apps/operations/orders-gateway-sync.php': 'bd609939846e00c3c258e776fbfae5e74904b74b9e1b9bd3c8d017eab02107f0',
    'apps/operations/orders-board-action.php': '4069f0d3efaed469b115cf67b0167da8faf9899e5fe8f2d1b4459a8e24076ffc',
    'apps/operations/sync-orders.php': 'e56d358eb6f402b076f0312d6a02ff5d73cb3d1191fa00305ee106472b0f5fe6',
}
HOOKS = list(BASELINES)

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
    stage=str(Path(path).with_name('.courier-'+os.urandom(12).hex()+Path(path).suffix))
    try:
        ftp.storbinary('STOR '+stage,io.BytesIO(new))
        if read(ftp,stage)!=new or read(ftp,path)!=old: raise RuntimeError('Staging mismatch '+path)
        ftp.rename(stage,path)
    finally:
        try: ftp.delete(stage)
        except ftplib.error_perm as err:
            if not str(err).startswith('550'): raise

def overlay(before):
    wanted = {p:Path(p).read_bytes() for p in NEW}
    with tempfile.TemporaryDirectory() as root:
        for path in HOOKS + NEW:
            file = Path(root, path)
            file.parent.mkdir(parents=True, exist_ok=True)
            data = wanted[path] if path in NEW else before[path]
            file.write_bytes(data.replace(b'\r\n', b'\n'))
        subprocess.run(['patch','--batch','--fuzz=0','-p1','-d',root], check=True,
                       input=Path('scripts/courier-live.patch').read_bytes())
        for path in HOOKS:
            data = Path(root, path).read_bytes()
            if digest(before[path]) == digest(data):
                raise RuntimeError('Missing patch for '+path)
            if b'\r\n' in before[path]:
                data = data.replace(b'\n', b'\r\n')
            wanted[path] = data
        for path, data in wanted.items():
            cmd = ['php','-l'] if path.endswith('.php') else ['node','--check']
            subprocess.run(cmd, input=data, check=True)
        subprocess.run(['php','tests/courier-payments.php',root],check=True)
    return wanted

def check_http(wanted):
    base='https://portal.hambelelaorganic.com/'
    for path in ('assets/js/orders-board.js','assets/js/portal.js'):
        body=subprocess.check_output(['curl','--retry','2','--max-time','20','-fsS',base+path+'?v='+digest(wanted[path])[:12]])
        if digest(body)!=digest(wanted[path]):raise RuntimeError('Asset mismatch '+path)
    for path in ('apps/operations/orders-board.php','api/notifications.php?mode=summary'):
        code=subprocess.check_output(['curl','--retry','2','--max-time','20','-sS','-o','/dev/null','-w','%{response_code}',base+path])
        if code not in (b'302',b'303',b'401',b'403'):raise RuntimeError('Login check '+path+': '+code.decode())
    print('Browser scripts and login boundaries verified')

def release(ftp):
    before={p:read(ftp,p) for p in HOOKS+NEW}
    for p,h in BASELINES.items():
        if not before[p] or digest(before[p])!=h:raise RuntimeError('Live baseline changed '+p)
    for p in NEW:
        if before[p] is not None:raise RuntimeError('File exists '+p)
    wanted = overlay(before)
    print('Verified all production baselines and syntax',flush=True)
    with zipfile.ZipFile('courier-backup.zip','w',zipfile.ZIP_DEFLATED) as z:
        for p in HOOKS:z.writestr(p,before[p])
        z.writestr('new-files.txt','\n'.join(NEW))
    touched=[]
    try:
        for path,new in wanted.items():
            touched.append(path)
            replace(ftp,path,before[path],new)
            if read(ftp,path)!=new:raise RuntimeError('Readback failed '+path)
            print('Verified',path,digest(new),flush=True)
        check_http(wanted)
    except Exception:
        failed=[]
        for path in reversed(touched):
            try:
                current=read(ftp,path)
                if current==before[path]:continue
                if current!=wanted[path]:raise RuntimeError('Concurrent edit')
                replace(ftp,path,current,before[path])
                if read(ftp,path)!=before[path]:raise RuntimeError('Restore failed')
            except Exception: failed.append(path)
        if failed:raise RuntimeError('Rollback needs review: '+', '.join(failed))
        print('Restored prior files')
        raise
    print('Published and verified courier routing and packer notices')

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
