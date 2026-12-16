import io,os,time,hashlib,ssl,ftplib,socket,runpy
from pathlib import Path

def deliver(ftp):
    # Verify the previously released code before applying any data.
    lib=runpy.run_path('scripts/hr-quiz-release.py')
    read=lib['read']
    for path in lib['NEW']+lib['HOOKS']:
        if read(ftp,path)!=Path(path).read_bytes(): raise RuntimeError('Release mismatch')
    pin='d488a2c4874a636aab732cb0902f862eb35bd3b2ce3d93ed419e56179a56225f'
    path='hr-apply-'+pin[:32]+'.php'
    source=Path('scripts/hr-content/single.php.in').read_text().replace('__DIGEST__',pin).encode()
    if read(ftp,path)!=None:raise RuntimeError('Already active')
    try:
        ftp.storbinary('STOR '+path,io.BytesIO(source))
        if read(ftp,path)!=source:raise RuntimeError('Readback failed')
        print('Ready for the pinned one-time import',flush=True)
        for i in range(15):
            time.sleep(4)
            ftp.voidcmd('NOOP')
    finally:
        if read(ftp,path)==source:ftp.delete(path)
        if read(ftp,path)!=None:raise RuntimeError('Check cleanup')
    print('Temporary release file removed')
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
