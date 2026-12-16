"""Publish the timed quiz upgrade on top of the existing Notice Board."""
from pathlib import Path
import os,ftplib,socket,ssl,time,subprocess,runpy,zipfile
board=runpy.run_path('scripts/hr-board-release.py')
digest,read,replace=(board[k] for k in ('digest','read','replace'))
HR='apps/hr-portal/'
NEW=[HR+'includes/driver-widget.php']
BASELINES={
    'apps/hr-portal/includes/notice-board.css': '496c38149b36d0a16cf09f3c1614d534321e5e8eceed5b944c48e7cef6e440f0',
    'apps/hr-portal/includes/notice-board.js': '95fef7409e58d82090b78b33cebc6938ac94e6234f3ae412f372e4936f9521e8',
    'apps/hr-portal/includes/timed-quiz.php': '4c9c6ac3fb5298c2e9f3844a1605b73beb3338c2641db76d87ddb9740252d360',
    'apps/hr-portal/includes/notice-board.php': '672617393173df1ac2094dc35e323c5d42a5f03c43ec0b360d3c7485c3ca5ba1',
    'apps/hr-portal/notice-board.php': '1343a631a4f280312c914bfb4caaf674decd0e8c03f20aabf465e04c82b9f598',
}
LOGIN=HR+'portal-login.php'
DRIVER='shared/delivery/dashboard/View.php'
HOOKS=list(BASELINES)+[LOGIN,DRIVER]
def overlay(p,body):
    source=body.replace(b'\r\n',b'\n').decode()
    if p==LOGIN:
        local=Path(p).read_text()
        anchor='    if ($canManageHr) {'
        addition=local[local.index('    // The driver dashboard uses'):local.index(anchor)]
    else:
        anchor='<section class="ho-driver-dashboard__card ho-driver-dashboard__cash-home">'
        addition="<?php if (!"+chr(36)+"local) require BASE_PATH.'/apps/hr-portal/includes/driver-widget.php'; ?>\n"
        if digest(source.replace(addition,'').encode())!='74534efc1f9cdfc93a8aef49d73879b332ca1d474af3b84e95356830e531adfa': raise RuntimeError('Dashboard changed')
    if source.count(anchor)!=1:raise RuntimeError('Unexpected live hook '+p)
    if addition in source:return body
    source=source.replace(anchor,addition+anchor)
    return (source.replace('\n','\r\n') if b'\r\n' in body else source).encode()

def check_http(wanted):
    base='https://portal.hambelelaorganic.com/'
    for path in HOOKS[:2]:
        body=subprocess.check_output(['curl','--retry','2','--max-time','15','-fsS',base+path+'?release='+os.environ['GITHUB_SHA']])
        if digest(body)!=digest(wanted[path]):raise RuntimeError('Asset mismatch '+path)
    for path in ('index.php',HR+'portal-login.php?hr_board=peek',HR+'portal-login.php?hr_board=driver',HR+'notice-board.php',HR+'notice-board.php?api=1',HR+'self-service.php'):
        code=subprocess.check_output(['curl','--max-time','15','-sS','-o','/dev/null','-w','%{response_code}',base+path])
        if code not in (b'302',b'303'):raise RuntimeError('Login check '+path+': '+code.decode())
    print('Public assets and anonymous login redirects verified')

def release(ftp):
    before={p:read(ftp,p) for p in HOOKS+NEW}
    for p,h in BASELINES.items():
        if not before[p] or digest(before[p]) not in (h,digest(Path(p).read_bytes())):raise RuntimeError('Live baseline changed '+p)
    for p in NEW:
        if before[p] not in (None,Path(p).read_bytes()):raise RuntimeError('File exists '+p)
    wanted={p:Path(p).read_bytes() for p in NEW+list(BASELINES)}
    wanted.update({p:overlay(p,before[p]) for p in [LOGIN,DRIVER]})
    for p,b in wanted.items():
        if p.endswith('.php'):
            result=subprocess.run(['php','-l'],input=b,capture_output=True)
            if result.returncode:raise RuntimeError('PHP lint failed '+p)
    print('Verified all production baselines and syntax',flush=True)
    with zipfile.ZipFile('hr-notice-backup.zip','w',zipfile.ZIP_DEFLATED) as z:
        for p in HOOKS:z.writestr(p,before[p])
        z.writestr('new-files.txt','\n'.join(NEW))
    deliver=runpy.run_path('scripts/hr-check.py')['deliver']
    deliver(ftp,'schema')
    touched=[]
    try:
        for path,new in wanted.items():
            if before[path]==new:continue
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
    deliver(ftp,'enable')
    print('Verified driver-only HR notice registration')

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
    with ftp:release(ftp)
