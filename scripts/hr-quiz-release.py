"""Publish the timed quiz upgrade on top of the existing Notice Board."""
from pathlib import Path
import os,ftplib,socket,ssl,time,subprocess,runpy,zipfile
board=runpy.run_path('scripts/hr-board-release.py')
digest,read,replace=(board[k] for k in ('digest','read','replace'))
HR='apps/hr-portal/'
NEW=[]
BASELINES={
    'apps/hr-portal/includes/notice-board.css': '1ff4bb0868a99a577493e13ad644419bb3df99046d0abe7b26451a7492011f0f',
    'apps/hr-portal/includes/notice-board.js': '3007126f8b3c5ea5bdd7e1d5c9fbe3d33a1ee34ec9dc85d080d4473396bf93db',
    'apps/hr-portal/includes/timed-quiz.php': 'c7f54da6fa9e98367fb94b7016bab1445be43a3bf71bc93912369cf90ec30f58',
    'apps/hr-portal/includes/notice-board.php': 'eb6bbccd8c1acbb19c4880aac6d940ab84c597c7802521725864b9884a384eac',
    'apps/hr-portal/notice-board.php': '1343a631a4f280312c914bfb4caaf674decd0e8c03f20aabf465e04c82b9f598',
    'apps/hr-portal/includes/driver-widget.php': '137e06ca6ca9936ec1d61fa444612dca92bfe0ff5df9a7b596a9a0127192c81f',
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
        addition="<?php if (!$local) require BASE_PATH.'/apps/hr-portal/includes/driver-widget.php'; ?>\n"
        if digest(source.replace(addition,'').encode())!='74534efc1f9cdfc93a8aef49d73879b332ca1d474af3b84e95356830e531adfa': raise RuntimeError('Dashboard changed')
    if source.count(anchor)!=1:raise RuntimeError('Unexpected live hook '+p)
    if addition in source:return body
    if (p==LOGIN and '// End driver notice board.' in source) or (p==DRIVER and 'driver-widget.php' in source):
        raise RuntimeError('Existing driver notice hook differs: '+p)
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
    print('Verified HR notice release')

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
