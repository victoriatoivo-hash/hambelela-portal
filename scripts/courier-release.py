"""Upgrade only the courier popup in the reviewed live browser script."""
import ftplib, hashlib, io, os, socket, ssl, subprocess, time
from pathlib import Path

SCRIPT = 'assets/js/portal.js'
BEFORE = '7bbabfe388fb73aaa66574978bfcfcd7fca79ba5b6d04851a406612b7bca99cf'
AFTER = 'fac89f2a99603622cf4b55daae3b38d96b004d8673864680e65450121be36d78'

def digest(b):
    return hashlib.sha256(b.replace(b'\r\n',b'\n')).hexdigest()
def read(ftp,path):
    out=io.BytesIO()
    try: ftp.retrbinary('RETR '+path,out.write)
    except ftplib.error_perm as err:
        if str(err).startswith('550'):return None
        raise
    return out.getvalue()

def replace(ftp,path,old,new):
    if new is None:
        if read(ftp,path)!=old:raise RuntimeError('Concurrent change '+path)
        ftp.delete(path)
        return
    stage=str(Path(path).with_name('.courier-'+os.urandom(12).hex()+Path(path).suffix))
    try:
        ftp.storbinary('STOR '+stage,io.BytesIO(new))
        if read(ftp,stage)!=new or read(ftp,path)!=old: raise RuntimeError('Staging mismatch '+path)
        ftp.rename(stage,path)
    finally:
        try: ftp.delete(stage)
        except ftplib.error_perm as err:
            if not str(err).startswith('550'): raise

def update(text, block):
    def once(old,new):
        nonlocal text
        if text.count(old)!=1: raise RuntimeError('Unexpected portal layout')
        text=text.replace(old,new)
    once('    const courierQueued = new Set();\n',block)
    once("      const isCourierPayment = notification.related_type === 'courier_order_paid';\n",'')
    once('      if (isCourierPayment) courierQueued.delete(Number(notification.id));\n','')
    once("isCourierPayment ? 'Packing' : ",'')
    once('isCourierPayment ? 15000 : 5000','5000')
    start=text.index('      if (isCourierPayment) toast.insertAdjacentHTML')
    once(text[start:text.index('\n', start)+1],'')
    start=text.index("      toast.querySelector('[data-toast-courier]')")
    once(text[start:text.index("      toast.querySelector('[data-toast-read]')",start)],'')
    start=text.index('        for (const notification of data.courier_payments || []) {')
    once(text[start:text.index('        const latest = ', start)],'        courierPayments(data.courier_payments);\n')
    return text

def overlay(original):
    local = Path(SCRIPT).read_text()
    start = local.index("    // Keep the server's unread list")
    block = local[start:local.index('    const showPortalToast = async (notification)', start)]
    data = update(original.replace(b'\r\n', b'\n').decode(), block).encode()
    if digest(data) != AFTER:
        raise RuntimeError('Popup differs from tested code')
    subprocess.run(['node', '--check'], input=data, check=True)
    return data.replace(b'\n', b'\r\n') if b'\r\n' in original else data

def release(ftp):
    old = read(ftp, SCRIPT)
    if not old or digest(old) != BEFORE:
        raise RuntimeError('Live script changed, recheck before publishing')
    new = overlay(old)
    try:
        replace(ftp, SCRIPT, old, new)
        if read(ftp, SCRIPT) != new:
            raise RuntimeError('Script readback mismatch')
        url = 'https://portal.hambelelaorganic.com/' + SCRIPT + '?v=' + AFTER[:12]
        body = subprocess.check_output(['curl','--retry','2','--max-time','20','-fsS',url])
        if digest(body) != AFTER:
            raise RuntimeError('Live script failed HTTP verification')
    except Exception:
        current = read(ftp, SCRIPT)
        if current == new:
            replace(ftp, SCRIPT, current, old)
            if read(ftp, SCRIPT) != old:
                raise RuntimeError('Restore failed')
        elif current != old:
            raise RuntimeError('Concurrent edit, check deployment')
        raise
    print('Verified centred courier payment dialog', AFTER)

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
