"""Publish only the approved delivery cashbook delta. Preserve concurrent portal changes."""
import ftplib
import io
import os
from pathlib import Path
import secrets
import socket
import ssl
import subprocess
import sys

BASE='67ca9bb267b55f38cf28a708bebd89cc818736a3'
FILES=('shared/delivery/AccountingService.php','assets/css/delivery-cashbook.css','apps/delivery/cashbook.php')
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

def checked_update(path,live):
    # This is a date-entry change only. No database migration or historical import.
    if live is None:raise RuntimeError('Missing deployed file '+path)
    base=subprocess.check_output(['git','show',BASE+':'+path]).replace(b'\r\n',b'\n')
    target=Path(path).read_bytes().replace(b'\r\n',b'\n')
    if live.replace(b'\r\n',b'\n') not in (base,target):
        raise RuntimeError('Live revision changed. Check '+path+' before deployment.')
    return target.replace(b'\n',b'\r\n') if b'\r\n' in live else target

before={}
after={}
published=[]
try:
    conflicts=[]
    for path in FILES:
        before[path]=read(path)
        try:after[path]=checked_update(path,before[path])
        except RuntimeError as error:
            print(error,flush=True);conflicts.append(path);continue
        if path.endswith('.php'):subprocess.run(['php','-l'],input=after[path],check=True,stdout=subprocess.DEVNULL)
        if path.endswith('.js'):subprocess.run(['node','--check'],input=after[path],check=True,stdout=subprocess.DEVNULL)
        print('Validated',path,flush=True)
    if conflicts:raise RuntimeError('Unresolved live changes: '+', '.join(conflicts))
    if MODE=='deploy':
        for path in FILES:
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
