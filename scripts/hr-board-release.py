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
        code=read(ftp,path).decode().splitlines()
        if path.endswith('portal-login.php'):
            for i,line in enumerate(code):
                if any(t in line for t in ('$accountStmt->closeCursor','session_write_close();','$destination =','$allowedReturn =','$account =','$portalUserId =','$canManageHr =','$hrDb =','$hrEmployeeId =','$accountStmt =','EXCEPTION_START')):
                    print(i,line[:185])
                if '$accountStmt->closeCursor' in line:
                    for k in code[i+1:i+19]:print(k[:135])
        if path.endswith('self-service.php'):
            for line in code[-13:]:print(line[:125])
        if path.endswith('ess-dashboard.php'):
            for line in code[-5:]:print(line[:125])
        if 'sidebar.php' in path:
            for line in code:
                if "navItem('dashboard.php'" in line or "empNavItem('self-service.php'" in line: print(line[:160])
if __name__=='__main__':
    host = os.environ['FTP_SERVER']
    canonical = 's11745.sgp1.stableserver.net'
    if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):
        host = canonical
    with ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=45) as ftp:
        ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD'])
        ftp.prot_p()
        release(ftp)
