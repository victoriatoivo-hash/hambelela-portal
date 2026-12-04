"""Publish only the approved delivery cashbook delta. Preserve concurrent portal changes."""
import base64
import ftplib
import hashlib
import io
import json
import os
from pathlib import Path
import secrets
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

BASE='6dc004ba75a108975eed29275a3f11988d21c59e'
FILES=(
    'shared/delivery/Cashbook.php','shared/delivery/CashbookHistory.php',
    'assets/css/delivery-cashbook.css','assets/css/delivery-cashbook-reminder.css','assets/js/delivery-cashbook.js','assets/js/delivery-cashbook-reminder.js',
    'shared/delivery/DeliveryPolicy.php','shared/delivery/PartnerAccess.php','shared/delivery/PartnerShell.php',
    'shared/delivery/PortalShell.php','shared/delivery/AccountingService.php',
    'apps/delivery/cashbook.php','apps/delivery/partner/cashbook.php','shared/delivery/WorkspaceApps.php',
    'apps/delivery/partner/workspace.php','apps/operations/bookkeeping.php','shared/footer.php')
MODE=sys.argv[1]
if MODE not in ('preflight','deploy') or subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()!=os.environ['GITHUB_SHA']:
    sys.exit('Use the checked-out release commit.')
host=os.environ['FTP_SERVER']
canonical='s11745.sgp1.stableserver.net'
if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):host=canonical
ftp=ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=45)
ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD'])
ftp.prot_p()

def read(path):
    data=io.BytesIO()
    try:
        ftp.retrbinary('RETR '+path,data.write)
    except ftplib.error_perm as error:
        if not str(error).startswith('550'):raise
        if path.split('/')[-1] in [v.rstrip('/').split('/')[-1] for v in ftp.nlst(path.rsplit('/',1)[0])]:
            raise RuntimeError('Unreadable '+path)
        return None
    return data.getvalue()

def replace(path,expected,data):
    if read(path)!=expected:raise RuntimeError('Concurrent change to '+path)
    if data is None:
        ftp.delete(path)
    else:
        tmp=path+'.'+secrets.token_hex(12)+'.'+path.split('.')[-1]
        try:
            ftp.storbinary('STOR '+tmp,io.BytesIO(data))
            if read(tmp)!=data or read(path)!=expected:raise RuntimeError('Changed before publication '+path)
            ftp.rename(tmp,path)
        finally:
            try:ftp.delete(tmp)
            except ftplib.error_perm:pass
    if read(path)!=data:raise RuntimeError('Readback mismatch '+path)

def merge(path,live):
    target=Path(path).read_bytes()
    if live==target:return target
    base_object='320a1444bc2fd4c5ed6b3d0b5be5a56e9da2b7ec' if path=='shared/delivery/PortalShell.php' else BASE+':'+path
    old=subprocess.run(['git','show',base_object],capture_output=True)
    if old.returncode:
        if live is not None:raise RuntimeError('Existing unrelated file '+path)
        return target
    if live is None:raise RuntimeError('Missing deployed dependency '+path)
    if live==old.stdout:return target
    with tempfile.TemporaryDirectory() as directory:
        parts=[Path(directory)/i for i in ('live','base','change')]
        for part,data in zip(parts,(live,old.stdout,target)):part.write_bytes(data.replace(b'\r\n',b'\n'))
        result=subprocess.run(['git','merge-file','-p',*parts],capture_output=True)
        if result.returncode:
            blob=subprocess.check_output(['git','hash-object','--stdin'],input=live).decode().strip()
            raise RuntimeError('Overlapping live changes in '+path+' git blob '+blob)
        return result.stdout.replace(b'\n',b'\r\n') if b'\r\n' in live and b'\n' not in live.replace(b'\r\n',b'') else result.stdout

def db_check(mode):
    token=secrets.token_urlsafe(40)
    name='apps/delivery/cashbook-release-'+secrets.token_hex(16)+'.php'
    template=Path('scripts/delivery-cashbook-release-check.php').read_text()
    migration=Path('database/delivery/014-front-cashbook.sql').read_bytes()
    data=template.replace('__MIGRATION_SQL__',base64.b64encode(migration).decode()).replace('__RELEASE_HASH__',hashlib.sha256(token.encode()).hexdigest()).replace('__RELEASE_EXPIRY__',str(int(time.time())+480)).replace('__RELEASE_MODE__',mode).replace('__MIGRATION_HASH__',hashlib.sha256(migration).hexdigest()).encode()
    replace(name,None,data)
    try:
        request=urllib.request.Request('https://portal.hambelelaorganic.com/'+name,data=urllib.parse.urlencode({'token':token}).encode(),
            headers={'User-Agent':'Hambelela-Deployment-Validator/1.0','Content-Type':'application/x-www-form-urlencoded'})
        try:
            with urllib.request.urlopen(request,timeout=60) as response:result=json.load(response)
        except urllib.error.HTTPError as error:
            print('Host check HTTP',error.code,error.read(256).decode(errors='replace'));raise
        if result.get('ok') is not True:raise RuntimeError('Host check failed')
        print('Cashbook database check',json.dumps(result),flush=True)
    finally:
        replace(name,data,None)

before={}
after={}
published=[]
try:
    conflicts=[]
    for path in FILES:
        before[path]=read(path)
        try:after[path]=merge(path,before[path])
        except RuntimeError as error:
            print(error,flush=True);conflicts.append(path);continue
        if path.endswith('.php'):subprocess.run(['php','-l'],input=after[path],check=True,stdout=subprocess.DEVNULL)
        if path.endswith('.js'):subprocess.run(['node','--check'],input=after[path],check=True,stdout=subprocess.DEVNULL)
        print('Validated',path,flush=True)
    if conflicts:raise RuntimeError('Unresolved live changes: '+', '.join(conflicts))
    db_check('preflight')
    if MODE=='deploy':
        for path in FILES:
            if path=='apps/delivery/cashbook.php':db_check('deploy')
            if before[path]!=after[path]:
                published.append(path)
                replace(path,before[path],after[path])
        if any(read(p)!=after[p] for p in FILES):raise RuntimeError('Final live comparison failed')
        print('All',len(FILES),'live files verified.')
except BaseException:
    for path in reversed(published):
        try:
            if read(path)==after[path]:replace(path,after[path],before[path])
        except Exception:print('Rollback needs attention:',path,flush=True)
    raise
finally:
    ftp.close()
