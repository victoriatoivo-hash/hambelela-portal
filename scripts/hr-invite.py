"""Run fixed HR activity migration and authenticated reminder once."""
import hashlib,io,json,runpy,secrets,subprocess,time,urllib.request,urllib.parse
from pathlib import Path

def render(operation,proof):
    assert operation in ('install','invite','verify')
    bridge=Path('apps/hr-portal/portal-login.php').read_text()
    config=bridge[bridge.index('function hr_bridge_config_defines'):bridge.index('function hr_bridge_fail')]
    connection=bridge[bridge.index('    $local = isset('):bridge.index('    if ($canManageHr)')]
    trait=Path('apps/hr-portal/includes/timed-quiz.php').read_text()
    start=trait.index('$db->exec("CREATE TABLE IF NOT EXISTS hr_board_quiz_activity')
    ddl=trait[start:trait.index('");',start)+3]
    source=(Path('scripts/hr-invite.php.in').read_text()
        .replace('__PROOF__',hashlib.sha256(proof.encode()).hexdigest())
        .replace('__OP__',operation).replace('// CONFIG HELPERS',config)
        .replace('// HR CONNECTION',connection.replace('new HrBridgeUserException','new RuntimeException'))
        .replace('// ACTIVITY DDL',ddl)).encode()
    if subprocess.run(['php','-l'],input=source,capture_output=True).returncode:raise RuntimeError('Migration lint')
    return source

def deliver(ftp,operation):
    read=runpy.run_path('scripts/hr-board-release.py')['read']
    proof=secrets.token_hex(32)
    source=render(operation,proof)
    path='hr-activity-'+secrets.token_hex(20)+'.php'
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
        if status.get('result')!='verified':raise RuntimeError('Invitation check '+operation+' line '+str(status.get('line')))
        if 'delivery' in status: print('SealedCounts '+status['delivery'],flush=True)
        print('Verified '+operation,flush=True)
    finally:
        if read(ftp,path)==source:ftp.delete(path)
        if read(ftp,path) is not None: raise RuntimeError('Cleanup required')
        print('Removed temporary migration.',flush=True)
