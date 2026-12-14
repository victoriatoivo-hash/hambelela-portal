"""Apply only the POS widget diff to the verified production dashboard."""
import ftplib
import hashlib
import io
import os
from pathlib import Path
import socket
import ssl
import subprocess
import tempfile
import zipfile

BASE = 'f96bf328cfa2564b6f7b63323e3458a277613135'
# Live includes the My Performance tile and reminder styles absent from BASE.
# Pin both the reviewed originals and the locally rendered/tested results.
HASHES = {
    'assets/css/ess-dashboard.css': (
        '1d1f188571b4c4bee6f36e8f8c2309eb1f72a61a3f41a49869231bc1d8c271f8',
        'c9d738b79121e5b46eec664c6d8113dc5c9d014870f7d308c0abd37a93e8b158'),
    'shared/ess-dashboard.php': (
        'fdc735fc497ea183961cbf9fcfe4328a14955ec4e36f81124251cb9a70aee02f',
        '9cb0f15ab01d85d6b88a4051ca3b37baae5ad753ae6494d4f3a66d5eb452711b'),
}

def digest(data):
    return hashlib.sha256(data.replace(b'\r\n',b'\n')).hexdigest()

def prepare(before):
    patch = subprocess.check_output(['git','diff','-U2',BASE,'HEAD','--',*HASHES])
    with tempfile.TemporaryDirectory() as tmp:
        for path, data in before.items():
            if digest(data) != HASHES[path][0]:
                raise RuntimeError('Live dashboard changed. Stopping before upload.')
            target = Path(tmp, path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data.replace(b'\r\n',b'\n'))
        subprocess.run(['patch','--batch','--forward','-p1'],input=patch,cwd=tmp,check=True)
        after = {path:Path(tmp,path).read_bytes() for path in HASHES}
        for path, data in after.items():
            if digest(data) != HASHES[path][1]:
                raise RuntimeError('Unexpected patch output for '+path)
        subprocess.run(['php','-l','shared/ess-dashboard.php'],cwd=tmp,check=True)
        return after

def release(ftp):
    def read(path):
        data=io.BytesIO()
        ftp.retrbinary('RETR '+path,data.write)
        return data.getvalue()

    def replace(path,old,new):
        # Retain the PHP extension even for the short-lived staging file.
        temp=str(Path(path).with_name('.pos-'+os.urandom(12).hex()+Path(path).suffix))
        try:
            ftp.storbinary('STOR '+temp,io.BytesIO(new))
            if read(temp)!=new or read(path)!=old:
                raise RuntimeError('Changed files before publication: '+path)
            ftp.rename(temp,path)
            if read(path)!=new:
                raise RuntimeError('Read-back failed for '+path)
        finally:
            try:
                ftp.delete(temp)
            except ftplib.error_perm as error:
                if not str(error).startswith('550'):
                    raise

    before={path:read(path) for path in HASHES}
    if all(digest(before[path])==pair[1] for path,pair in HASHES.items()):
        print('Already deployed and verified')
        return
    after=prepare(before)
    with zipfile.ZipFile('dashboard-pos-backup.zip','w',zipfile.ZIP_DEFLATED) as backup:
        for path,data in before.items():
            backup.writestr(path,data)
    try:
        for path in HASHES:
            replace(path,before[path],after[path])
        for path in HASHES:
            if read(path)!=after[path]:
                raise RuntimeError('Final verification failed for '+path)
            print('Verified',path,digest(after[path]))
    except Exception:
        for path in reversed(HASHES):
            if read(path)==after[path]:
                replace(path,after[path],before[path])
        raise
    print('deployed-and-verified')

if __name__=='__main__':
    host = os.environ['FTP_SERVER']
    canonical = 's11745.sgp1.stableserver.net'
    if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):
        host = canonical
    with ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=45) as ftp:
        ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD'])
        ftp.prot_p()
        release(ftp)
