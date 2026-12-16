"""Run a single fixed HR maintenance check with sealed confirmation."""
import hashlib,io,json,runpy,secrets,subprocess,time,urllib.request,urllib.parse
from pathlib import Path

def render(proof):
    source=Path('scripts/hr-score-check.php.in').read_text().replace('__PROOF__',hashlib.sha256(proof.encode()).hexdigest()).encode()
    if subprocess.run(['php','-l'],input=source,capture_output=True).returncode:raise RuntimeError('Migration lint')
    return source

def deliver(ftp):
    read=runpy.run_path('scripts/hr-board-release.py')['read']
    proof=secrets.token_hex(32)
    source=render(proof)
    path='hr-check-'+secrets.token_hex(20)+'.php'
    if read(ftp,path) is not None:raise RuntimeError('Target in use')
    try:
        ftp.storbinary('STOR '+path,io.BytesIO(source))
        if read(ftp,path)!=source:raise RuntimeError('Staging mismatch')
        req=urllib.request.Request('https://portal.hambelelaorganic.com/'+path,data=urllib.parse.urlencode(dict(proof=proof)).encode(),headers={'User-Agent':'Hambelela-Notice-Report/1.0','Accept':'application/json'})
        for n in range(3):
            try:
                with urllib.request.urlopen(req,timeout=15) as response:
                    status=json.load(response)
                break
            except (ValueError,OSError):
                if n==2:raise RuntimeError('No confirmation') from None
                time.sleep(2)
        if status.get('result')!='verified':raise RuntimeError('Readback failed on line '+str(status.get('line')))
        print('SealedCounts '+status['delivery'],flush=True)
        print('Verified private HR maintenance receipt',flush=True)
        return True
    finally:
        if read(ftp,path) is not None:ftp.delete(path)
        if read(ftp,path) is not None: raise RuntimeError('Cleanup required')
        print('Removed temporary migration.',flush=True)
import os, ftplib, ssl, socket
if __name__=='__main__':
    host=os.environ['FTP_SERVER']
    canonical='s11745.sgp1.stableserver.net'
    if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):host=canonical
    for attempt in range(3):
        try:
            ftp=ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=12)
            ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD'])
            ftp.prot_p()
            break
        except (OSError,ftplib.error_temp):
            if attempt==2:raise
            time.sleep(5)
    with ftp:deliver(ftp)
