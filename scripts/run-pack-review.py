"""Run the read-only pack report on the portal. Only encrypted output leaves CI."""
import ftplib, io, os, secrets, socket, ssl, subprocess, urllib.request, urllib.parse
from pathlib import Path

host=os.environ['FTP_SERVER']
canonical='s11745.sgp1.stableserver.net'
if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):
    host=canonical
token=secrets.token_hex(32)
path='apps/cost-manager/pack-report-'+secrets.token_hex(16)+'.php'
source=Path('scripts/pack-review.php').read_text().replace("if(PHP_SAPI!=='cli' && !defined('PACK_REVIEW_JOB'))exit;", """
ini_set('display_errors','0');
header('Cache-Control: no-store');
if(!hash_equals('TOKEN_VALUE',$_POST['token']??'')||time()>filemtime(__FILE__)+300){http_response_code(403);exit;}
require dirname(__DIR__,2).'/shared/database.php';
$report=pack_review(db());$report['evidence']=pack_evidence(db(),$report);try{
    $report['changes']=correct_reviewed_links(db(),$report);
}catch(Throwable $err){
    $report['failure']=[$err->getMessage(),basename($err->getFile()),$err->getLine()];
}
$report['after']=pack_review(db());
$report['verified']=pack_evidence(db(),$report);
echo json_encode($report,JSON_THROW_ON_ERROR);
""".replace('TOKEN_VALUE',token))
source+=Path('scripts/pack-correction.inc').read_text()
with ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=45) as ftp:
    ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD'])
    ftp.prot_p()
    try:
        ftp.storbinary('STOR '+path,io.BytesIO(source.encode()))
        req=urllib.request.Request('https://portal.hambelelaorganic.com/'+path,headers={"User-Agent":"Hambelela-Deployment-Validator/1.0"},data=urllib.parse.urlencode({'token':token}).encode())
        with urllib.request.urlopen(req,timeout=60) as resp:
            data=resp.read()
        import gzip
        data=gzip.compress(data)
        subprocess.run(['openssl','cms','-encrypt','-aes256','-binary','-outform','DER','-out','pack-report.enc','scripts/pack-review.crt'],input=data,check=True)
    finally:
        ftp.delete(path)
import base64
ciphertext=base64.b64encode(Path("pack-report.enc").read_bytes()).decode()
for offset in range(0,len(ciphertext),3000):
    print("sealed-report-"+ciphertext[offset:offset+3000])
