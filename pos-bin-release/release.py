"""Publish only the new, tested POS Bin endpoint; preserve every existing portal file."""
import ftplib,hashlib,io,json,os,pathlib,secrets,socket,ssl,urllib.request,urllib.error
base=pathlib.Path(__file__).resolve().parent
data=(base/'pos-order-bin.php').read_bytes()
host=os.environ['FTP_SERVER'];canonical='s11745.sgp1.stableserver.net'
if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):host=canonical
with ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=35) as ftp:
    ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD']);ftp.prot_p()
    def names(path):return {s.rstrip('/').split('/')[-1] for s in ftp.nlst(path)}
    def read(path):
        out=io.BytesIO();ftp.retrbinary('RETR '+path,out.write);return out.getvalue()
    assert {'config.php','pos-identity-api.php'}<=names('.')
    assert {'database.php','pos-identity.php'}<=names('shared')
    identity=read('shared/pos-identity.php').decode()
    assert 'function pos_identity_session(' in identity and 'function pos_identity_employee(' in identity
    path='pos-order-bin.php'
    if path in names('.'):
        assert read(path)==data,'Existing endpoint differs; refusing overwrite.'
    else:
        tmp='pos-bin-release-'+secrets.token_hex(10)+'.php'
        try:
            ftp.storbinary('STOR '+tmp,io.BytesIO(data));assert read(tmp)==data
            assert path not in names('.');ftp.rename(tmp,path)
        finally:
            if tmp in names('.'):ftp.delete(tmp)
    assert read(path)==data
# Unauthenticated requests must be rejected. No source order is touched.
url='https://portal.hambelelaorganic.com/pos-order-bin.php'
try:
    urllib.request.urlopen(urllib.request.Request(url,data=b'{"operation":"probe","token":"invalid"}',headers={'Content-Type':'application/json'}),timeout=25)
    raise RuntimeError('Anonymous request was accepted')
except urllib.error.HTTPError as e:
    assert e.code==403,(e.code,'Unexpected smoke-test result')
    assert json.loads(e.read())['ok'] is False
print(json.dumps({'deployed':path,'sha256':hashlib.sha256(data).hexdigest(),'anonymous_access':'rejected','orders_modified_by_test':0}))
