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
def release(ftp):
    for path in HOOKS:
        b=read(ftp,path)
        print(path,digest(b) if b else 'absent', 'repo matches', b and digest(b)==digest(Path(path).read_bytes()))
        if b:
            for anchor in [b"navItem('dashboard.php'",b"empNavItem('self-service.php'",b'session_write_close();',b'$destination =',b'<!-- Latest Payslip preview -->',b'</body>', b'ess-inspiration-data',b"require_login();",b"$accountStmt->closeCursor();"]:
                if anchor in b:print(anchor,b.count(anchor))
    for path in ['notice-board.php','includes/notice-board.php','includes/notice-board.css','includes/notice-board.js']:
        print(path,'absent' if read(ftp,HR+path) is None else 'present')
if __name__=='__main__':
    host = os.environ['FTP_SERVER']
    canonical = 's11745.sgp1.stableserver.net'
    if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):
        host = canonical
    with ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=45) as ftp:
        ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD'])
        ftp.prot_p()
        release(ftp)
