import io,os,runpy,time,subprocess,json,urllib.parse,urllib.request,secrets,hashlib,ssl,ftplib,socket
from pathlib import Path
os.chdir('scripts/hr-competition')
def report(data):
    process=subprocess.run(['openssl','cms','-encrypt','-binary','-aes-256-cbc','-outform','PEM','certificate.pem'],input=json.dumps(data).encode(),stdout=subprocess.PIPE,check=True)
    print('SEALED '+''.join(process.stdout.decode().splitlines()[1:-1]),flush=True)
def audit(ftp):
    for file in ['includes/notice-board.php','notice-board.php','includes/notice-board.js','includes/notice-board.css','includes/notice-widget.php']:
        path='apps/hr-portal/'+file
        buf=io.BytesIO()
        ftp.retrbinary('RETR '+path,buf.write)
        print(path,buf.getvalue().replace(b'\r\n',b'\n')==Path('../../'+path).read_bytes().replace(b'\r\n',b'\n'),flush=True)
    token=secrets.token_hex(32)
    path='hr-report-'+secrets.token_hex(16)+'.php'
    src=Path('audit.php').read_text().replace('__EXPIRES__',str(int(time.time())+780)).replace('__DIGEST__',hashlib.sha256(token.encode()).hexdigest()).encode()
    def get(mode,**opts):
        req=urllib.request.Request('https://portal.hambelelaorganic.com/'+path,data=urllib.parse.urlencode(dict(mode=mode,credential=token,**opts)).encode(),headers={'User-Agent':'Hambelela-Notice-Report/1.0','Accept':'application/json'})
        for i in range(3):
            try:
                with urllib.request.urlopen(req,timeout=40) as f: return json.load(f)
            except Exception as e:
                if i==2:return {'error':type(e).__name__,'status':getattr(e,'code',None),'mime':str(e.headers.get('Content-Type')) if hasattr(e,'headers') else ''}
                time.sleep(2)
    try:
        ftp.storbinary('STOR '+path,io.BytesIO(src))
        for mode in ('audience','portal'):report({mode:get(mode)})
        for p in (1119,20568,3944):
            records={}
            for page in range(1,81):
                ftp.voidcmd('NOOP')
                rows=get('web',product=p,page=page)
                if not isinstance(rows,list) or (rows and all(row[0] in records for row in rows)):
                    report({'product':p,'incomplete':page,'reason':rows if isinstance(rows,dict) else 'repeated'})
                    break
                records.update({row[0]:row[1:] for row in rows})
                if len(rows)<100:break
            else:report({'product':p,'incomplete':80})
            from collections import Counter
            ct=Counter(); keys=[]; months=Counter()
            for source,status,paid,refunded,match,walk,uid,phone,email,month in records.values():
                ct[status]+=1
                if not match:ct['unmatched']+=1;continue
                if status not in ('processing','completed') or not paid or refunded:continue
                ct['eligible']+=1;ct['channel-'+source]+=1;months[month]+=1
                if walk or not (uid or phone or email):ct['anonymous']+=1;continue
                keys.append((uid,phone,email))
            groups=[]
            for row in keys:
                item={x for x in row if x}
                rest=[]
                for group in groups:
                    if group&item:item.update(group)
                    else:rest.append(group)
                groups=rest+[item]
            report(dict(product=p,total=len(records),count=len(groups),accountFirst=len({next(x for x in row if x) for row in keys}),phoneFirst=len({b or a or c for a,b,c in keys}),metrics=ct,months=months))
    finally:
        ftp.delete(path)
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
    with ftp:audit(ftp)
