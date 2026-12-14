"""Release limited to the HR board and the HR and dashboard hooks."""
import ftplib, hashlib, io, os, socket, ssl
from pathlib import Path
HR='apps/hr-portal/'
HOOKS=[HR+name for name in ('includes/sidebar.php','includes/emp-sidebar.php','portal-login.php','self-service.php')]+['shared/ess-dashboard.php']
def digest(b):
    return hashlib.sha256(b.replace(b'\r\n',b'\n')).hexdigest()
def read(ftp,path):
    out=io.BytesIO()
    try: ftp.retrbinary('RETR '+path,out.write)
    except ftplib.error_perm as err:
        if str(err).startswith('550'):return None
        raise
    return out.getvalue()

import subprocess, tempfile, time, zipfile

BASELINES=dict(zip(HOOKS,[
    'fb804527b134df1ca0727cee62c0733e1f5d22a0e533ec6894576d44e440c349',
    'ea8a7df1add0eefb33e9c204ab3000c0384fe0cfe409b70a13ebff3652ac1da6',
    '5e52f9b02187b5454f45908d67e6d0ff23bb1dffd9336e3c70015a9b6fd6d32b',
    'faa13dc357e9523e0bc548b291c04387ab1b8278cafaba2fe0a1e161a37c20c6',
    '9cb0f15ab01d85d6b88a4051ca3b37baae5ad753ae6494d4f3a66d5eb452711b'
]))
NEW=[HR+path for path in ('includes/notice-board.php','includes/notice-board.css','includes/notice-board.js','includes/notice-widget.php','notice-board.php')]

def once(s,anchor,block,after=False):
    if s.count(anchor)!=1: raise RuntimeError('Unexpected layout for '+anchor)
    return s.replace(anchor,anchor+block if after else block+anchor)

def overlay(path,source):
    local=Path(path).read_text()
    s=source.replace(b'\r\n',b'\n').decode()
    def block(start,end):
        i=local.index(start)
        return local[i:local.index(end,i)]
    if path.endswith('sidebar.php'):
        anchor="empNavItem('self-service.php'" if 'emp-sidebar' in path else "navItem('dashboard.php'"
        line=next(x for x in s.splitlines() if anchor in x)
        addition=next(x for x in local.splitlines() if "('notice-board.php'" in x)
        s=once(s,line,'\n'+addition,True)
    elif path.endswith('portal-login.php'):
        peek=block('    // HR notice peek','    session_write_close();\n    session_name(')
        s=once(s,"    require_once __DIR__ . '/includes/policy-system.php';\n    hrPolicyAssignCurrent($hrDb);",peek)
        s=once(s,'    $destination =',block("    if (!$canManageHr && is_string($_GET['notice']", '    $destination ='))
    elif path.endswith('self-service.php'):
        anchor='  </div>\n</div>\n</body>'
        s=once(s,anchor,block('    <?php include __DIR__.'+"'/includes/notice-widget.php'",anchor))
    else:
        anchor='<script type="application/json" id="ess-inspiration-data">'
        s=once(s,anchor,block("<?php if ($roleKey !== 'owner_admin' && function_exists('portal_user_can_access_feature')",anchor))
    if b'\r\n' in source:s=s.replace('\n','\r\n')
    return s.encode()

def replace(ftp,path,old,new):
    if new is None:
        if read(ftp,path)!=old:raise RuntimeError('Concurrent change '+path)
        ftp.delete(path)
        return
    stage=str(Path(path).with_name('.board-'+os.urandom(12).hex()+Path(path).suffix))
    try:
        ftp.storbinary('STOR '+stage,io.BytesIO(new))
        if read(ftp,stage)!=new or read(ftp,path)!=old: raise RuntimeError('Staging mismatch '+path)
        ftp.rename(stage,path)
    finally:
        try: ftp.delete(stage)
        except ftplib.error_perm as err:
            if not str(err).startswith('550'): raise

def check_http(wanted):
    base='https://portal.hambelelaorganic.com/'
    for path in NEW[1:3]:
        body=subprocess.check_output(['curl','--retry','2','--max-time','15','-fsS',base+path+'?release='+os.environ['GITHUB_SHA']])
        if digest(body)!=digest(wanted[path]):raise RuntimeError('Asset mismatch '+path)
    for path in ('index.php',HR+'portal-login.php?hr_board=peek',HR+'notice-board.php',HR+'notice-board.php?api=1',HR+'self-service.php'):
        code=subprocess.check_output(['curl','--max-time','15','-sS','-o','/dev/null','-w','%{response_code}',base+path])
        if code not in (b'302',b'303'):raise RuntimeError('Login check '+path+': '+code.decode())
    print('Public assets and anonymous login redirects verified')

def release(ftp):
    before={p:read(ftp,p) for p in HOOKS+NEW}
    for p,h in BASELINES.items():
        if not before[p] or digest(before[p])!=h:raise RuntimeError('Live baseline changed '+p)
    for p in NEW:
        if before[p] is not None:raise RuntimeError('File exists '+p)
    wanted={p:Path(p).read_bytes() for p in NEW}
    for p in HOOKS: wanted[p]=overlay(p,before[p])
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
    print('Published and verified HR Notice Board')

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
