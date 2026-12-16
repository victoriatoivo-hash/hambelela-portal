"""Apply the notice-only registration after validating both existing records."""
import hashlib,io,json,runpy,secrets,subprocess,time,urllib.request,urllib.parse
from pathlib import Path

def render(proof,step):
    assert step in ('schema','enable')
    board=Path('apps/hr-portal/includes/notice-board.php').read_text()
    start=board.index('$db->exec("CREATE TABLE IF NOT EXISTS hr_board_direct_drivers')
    ddl=board[start:board.index('");',start)+3]
    source=Path('scripts/hr-check.php.in').read_text().replace('// DDL',ddl).replace('__STEP__',step).replace('__PROOF__',hashlib.sha256(proof.encode()).hexdigest()).encode()
    if subprocess.run(['php','-l'],input=source,capture_output=True).returncode:raise RuntimeError('Migration lint')
    return source

def deliver(ftp,step):
    read=runpy.run_path('scripts/hr-board-release.py')['read']
    proof=secrets.token_hex(32)
    source=render(proof,step)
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
        if 'delivery' in status:print('SealedCounts '+status['delivery'],flush=True)
        print('Verified account check',flush=True)
        return True
    finally:
        if read(ftp,path)==source:ftp.delete(path)
        if read(ftp,path) is not None: raise RuntimeError('Cleanup required')
        print('Removed temporary migration.',flush=True)
