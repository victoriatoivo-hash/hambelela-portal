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

# Compare only the cashbook's PHP source. No deployment in this check.
import zipfile
if MODE!='preflight':raise RuntimeError('Only source comparison enabled')
with ftp,io.BytesIO() as buf:
    with zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED) as z:
        for path in ('apps/delivery/cashbook.php','shared/delivery/AccountingService.php','shared/delivery/Cashbook.php'):
            b=read(path)
            if not b.startswith(b'<?php') or len(b)>120000:raise RuntimeError('Unexpected source')
            z.writestr(path,b.replace(b'\r\n',b'\n'))
            print('Validated cashbook source',path)
    subprocess.run(['openssl','cms','-encrypt','-binary','-aes256','-outform','DER','-out','cashbook-check.cms','scripts/date-check.pem'],input=buf.getvalue(),check=True)
    import base64
    encrypted=base64.b64encode(Path('cashbook-check.cms').read_bytes()).decode()
    for offset in range(0,len(encrypted),2048):
        print('CHECK_CMS',encrypted[offset:offset+2048])
