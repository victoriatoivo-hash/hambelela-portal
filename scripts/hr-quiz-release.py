"""Publish the timed quiz upgrade on top of the existing Notice Board."""
from pathlib import Path
import os,ftplib,socket,ssl,time,subprocess,runpy,zipfile
board=runpy.run_path('scripts/hr-board-release.py')
digest,read,replace=(board[k] for k in ('digest','read','replace'))
HR='apps/hr-portal/'
NEW=[]
BASELINES={
    'apps/hr-portal/includes/notice-board.css': '5de21aa53a4a115790f3d50c05a7c4380dc1eff91f65886f9f8d4543139805b7',
    'apps/hr-portal/includes/notice-board.js': 'f3d3e219d11a57e4b4c3f6d56f1f8e7c3713316efbb4d54db0000c26710c5585',
    'apps/hr-portal/includes/timed-quiz.php': '75acf193f1f35ad8f87334e42719ad77bf9aa0c15b5b34d848f316c2c07281d1',
    'apps/hr-portal/includes/notice-board.php': '0d50d5531e8c7f68a15aec41ce95e762a9ef6207b2ed57ea20f95fc17a83a0df',
    'apps/hr-portal/notice-board.php': 'b3cddfadb0d154bf8bd656b19d93c998d70f22a3542359065ec7e631f5596a9b',
}
PRIOR={'apps/hr-portal/portal-login.php': "    // HR notice peek uses the verified account without changing the HR session.\n    if (($_GET['hr_board'] ?? '') === 'peek') {\n        header('Cache-Control: private, no-store');\n        header('Content-Type: application/json; charset=utf-8');\n        header('X-Content-Type-Options: nosniff');\n        if ($canManageHr || $account['role'] !== 'employee') {\n            http_response_code(403);\n            exit;\n        }\n        session_write_close();\n        require_once __DIR__.'/includes/notice-board.php';\n        $noticeBoard = new HrNoticeBoard($hrDb, [\n            'id' => (int)$account['id'], 'role' => 'employee', 'emp_id' => (int)$account['employee_id']\n        ]);\n        echo json_encode($noticeBoard->view(true), JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE);\n        exit;\n    }\n    // End HR notice peek.", 'shared/ess-dashboard.php': '<script defer data-popup="1" data-session="<?= hash(\'sha256\', $_SESSION[\'user\'][\'id\'].\'|\'.($_SESSION[\'authenticated_at\'] ?? \'\')) ?>" src="<?= BASE_URL ?>/apps/hr-portal/includes/notice-board.js?v=1"></script>'}
HOOKS=list(BASELINES)+list(PRIOR)
def overlay(p,b):
    old=b.decode().replace('\r\n','\n')
    src=Path(p).read_text()
    if p.endswith('portal-login.php'):
        end='    // End HR notice peek.'
        hook=src[src.index('    // HR notice peek'):src.index(end)+len(end)]
    else:
        hook=next(line for line in src.splitlines() if '<script defer data-popup="1"' in line)
    if old.count(hook)==1:return b
    if old.count(PRIOR[p])!=1:raise RuntimeError('Changed live HR hook '+p)
    result=old.replace(PRIOR[p],hook)
    return (result.replace('\n','\r\n') if b'\r\n' in b else result).encode()

def check_http(wanted):
    base='https://portal.hambelelaorganic.com/'
    for path in HOOKS[:2]:
        body=subprocess.check_output(['curl','--retry','2','--max-time','15','-fsS',base+path+'?release='+os.environ['GITHUB_SHA']])
        if digest(body)!=digest(wanted[path]):raise RuntimeError('Asset mismatch '+path)
    for path in ('index.php',HR+'portal-login.php?hr_board=peek',HR+'notice-board.php',HR+'notice-board.php?api=1',HR+'self-service.php'):
        code=subprocess.check_output(['curl','--max-time','15','-sS','-o','/dev/null','-w','%{response_code}',base+path])
        if code not in (b'302',b'303'):raise RuntimeError('Login check '+path+': '+code.decode())
    print('Public assets and anonymous login redirects verified')

def release(ftp):
    before={p:read(ftp,p) for p in HOOKS+NEW}
    for p,h in BASELINES.items():
        if not before[p] or digest(before[p]) not in (h,digest(Path(p).read_bytes())):raise RuntimeError('Live baseline changed '+p)
    for p in NEW:
        if before[p] not in (None,Path(p).read_bytes()):raise RuntimeError('File exists '+p)
    wanted={p:Path(p).read_bytes() for p in HOOKS[2:5]}
    wanted[HOOKS[5]]=overlay(HOOKS[5],before[HOOKS[5]])
    wanted.update({p:Path(p).read_bytes() for p in HOOKS[:2]})
    wanted[HOOKS[6]]=overlay(HOOKS[6],before[HOOKS[6]])
    for p,b in wanted.items():
        if p.endswith('.php'):
            result=subprocess.run(['php','-l'],input=b,capture_output=True)
            if result.returncode:raise RuntimeError('PHP lint failed '+p)
    print('Verified all production baselines and syntax',flush=True)
    with zipfile.ZipFile('hr-notice-backup.zip','w',zipfile.ZIP_DEFLATED) as z:
        for p in HOOKS:z.writestr(p,before[p])
        z.writestr('new-files.txt','\n'.join(NEW))
    deliver=runpy.run_path('scripts/hr-invite.py')['deliver']
    deliver(ftp,'install')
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
    deliver(ftp,'invite')
    print('Verified invitation release and privacy checks')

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
