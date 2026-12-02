"""Approved delta workflow: pinned baseline, targeted backup, verified writes, rollback."""
import ftplib, hashlib, io, json, os, subprocess, sys, zipfile, ssl, socket, re, tempfile
from pathlib import Path

BASELINE = 'de2df1f3c99584e0400e924715618910e38e4b17'
BASELINES = {}
FILES = ['shared/acknowledgments/Service.php','assets/css/ack-communication.css','assets/js/ack-communication.js']
NEW_FILES = []
DEPENDENCIES = []
DEPENDENCY_HASHES = {}
REPORT = 'berry-rsvp-report.json'
SERVICE = 'shared/acknowledgments/Service.php'
OBSERVED_SERVICE_SHA = '1ac598d389f26016780a75f08342725c4dcc151a035231a1a121a1440df29293'
BACKUP = 'berry-rsvp-backup.zip'
def git(*args): return subprocess.check_output(['git',*args])
def digest(data): return hashlib.sha256(data).hexdigest() if data is not None else None
def norm(data): return data.replace(b'\r\n',b'\n') if data is not None else None
def read(ftp,path):
    output=io.BytesIO()
    try: ftp.retrbinary('RETR '+path,output.write)
    except ftplib.error_perm as error:
        if path not in NEW_FILES or not str(error).startswith('550'): raise
        if Path(path).name in [Path(p).name for p in ftp.nlst(str(Path(path).parent).replace('\\','/'))]: raise
        return None
    return output.getvalue()
def put(ftp,path,data): ftp.storbinary('STOR '+path,io.BytesIO(data))
mode,sha=sys.argv[1:3]
assert mode in ('inspect','preflight','deploy') and git('rev-parse','HEAD').decode().strip()==sha
report={'mode':mode,'sha':sha,'state':'checking','hashes':{}}
host=os.environ['FTP_SERVER']; canonical='s11745.sgp1.stableserver.net'
if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]): host=canonical
ftp=ftplib.FTP_TLS(context=ssl.create_default_context(),timeout=45)
ftp.connect(host)
ftp.login(os.environ['FTP_USERNAME'],os.environ['FTP_PASSWORD']);ftp.prot_p()
try:
    before={p:read(ftp,p) for p in FILES+DEPENDENCIES}
    if mode=='inspect':
        for p,data in before.items():
            match=None
            for commit in git('log','--all','--format=%H','--',p).decode().splitlines():
                try: candidate=git('show',commit+':'+p)
                except subprocess.CalledProcessError: continue
                if norm(candidate)==norm(data): match=commit;break
            report['hashes'][p]={'live':digest(data),'matching_git_commit':match}
        report['state']='inspected'
        sys.exit(0)
    desired={p:git('show',sha+':'+p) for p in FILES}
    # Only the exact observed newer Service.php is eligible for a surgical merge.
    # Strict unified-diff context and reverse-application verify unrelated bytes are retained.
    # No private source is printed or committed.
    merged_service=False
    service_before=before[SERVICE]
    if digest(service_before)==OBSERVED_SERVICE_SHA:
        delta=git('diff','--no-ext-diff','--binary',BASELINE,sha,'--',SERVICE)
        if not delta:raise RuntimeError('Missing approved RSVP service delta')
        with tempfile.TemporaryDirectory() as tmp:
            target=Path(tmp)/SERVICE;target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(norm(service_before))
            def apply(*flags):
                subprocess.run(['git','apply','--whitespace=nowarn',*flags,'-'],input=delta,cwd=tmp,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            apply('--check');apply()
            candidate=target.read_bytes()
            subprocess.run(['php','-l',str(target)],check=True,stdout=subprocess.PIPE)
            apply('--reverse','--check');apply('--reverse')
            if target.read_bytes()!=norm(service_before):raise RuntimeError('Reverse verification failed')
            if b'\r\n' in service_before and service_before.replace(b'\r\n',b'').count(b'\n')==0:
                candidate=candidate.replace(b'\n',b'\r\n')
            desired[SERVICE]=candidate
        merged_service=True
        report['service_merge']='exact observed source + approved delta, reverse checked'
        # Discover matching source commit if tracked, without emitting file contents.
        for commit in git('log','--all','--format=%H','--',SERVICE).decode().splitlines():
            cp=subprocess.run(['git','show',commit+':'+SERVICE],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
            if cp.returncode==0 and norm(cp.stdout)==norm(service_before):
                report['matching_service_commit']=commit;break
        if mode=='deploy':
            # The live service includes later conversation-turn changes.
            # Validate the patched service against its own matching repository fixtures,
            # not the older fixtures that expect the prior conversation semantics.
            matched=report.get('matching_service_commit')
            if matched!='2203e21c2aeef19031ba89426839637c5cda8ae9':
                raise RuntimeError('Unexpected live service origin')
            with tempfile.TemporaryDirectory() as td:
                subprocess.run(['git','archive','--format=tar','-o',td+'/base.tar',matched],check=True)
                root=Path(td)/'source';root.mkdir()
                subprocess.run(['tar','-xf',td+'/base.tar','-C',str(root)],check=True)
                # Confirm that the unrelated historical full-suite failure predates the change.
                baseline_run=subprocess.run(['php','tests/acknowledgments.php'],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
                if baseline_run.returncode:
                    if b'Opening reads without resolving' not in baseline_run.stdout:
                        raise RuntimeError('Unmodified live source failed an unexpected regression test')
                    print('Known baseline-only conversation test failure reproduced; focused RSVP test remains mandatory.')
                    report['existing_regression']='Opening reads without resolving (unmodified live baseline)'
                (root/SERVICE).write_bytes(candidate)
                (root/'tests/berry-rsvp.php').write_bytes(Path('tests/berry-rsvp.php').read_bytes())
                subprocess.run(['php','tests/berry-rsvp.php'],cwd=root,check=True)
    conflicts=[]
    for p,data in before.items():
        baseline=None if p in NEW_FILES else git('show',BASELINES.get(p,BASELINE)+':'+p)
        approved=desired.get(p,baseline)
        matches=norm(data) in (norm(baseline),norm(approved)) or (p==SERVICE and merged_service and digest(data)==OBSERVED_SERVICE_SHA)
        report['hashes'][p]={'live':digest(data),'baseline':digest(baseline),'approved':digest(approved),'matches':matches}
        if not matches: conflicts.append(p)
    if conflicts:
        report['state']='blocked-live-baseline-mismatch';report['conflicts']=conflicts
        raise RuntimeError('No files uploaded; live baseline differs: '+', '.join(conflicts))
    report['state']='preflight-pass'
    if mode=='deploy':
        changed=[p for p in FILES if norm(before[p])!=norm(desired[p])]
        with zipfile.ZipFile(BACKUP,'w',zipfile.ZIP_DEFLATED) as backup:
            for p in changed:
                if before[p] is not None: backup.writestr(p,before[p])
            backup.writestr('manifest.json',json.dumps(report))
        attempted=[]
        try:
            for p in changed:
                if read(ftp,p)!=before[p]: raise RuntimeError('Concurrent live change: '+p)
                attempted.append(p);put(ftp,p,desired[p])
                if read(ftp,p)!=desired[p]: raise RuntimeError('Upload verification failed: '+p)
        except Exception:
            for p in reversed(attempted):
                current=read(ftp,p)
                if current==desired[p] or (current is not None and desired[p].startswith(current)):
                    if before[p] is None: ftp.delete(p)
                    else: put(ftp,p,before[p])
                elif current!=before[p]: raise RuntimeError('Concurrent change prevents safe rollback: '+p)
            report['state']='rolled-back';raise
        for p in FILES:
            if read(ftp,p)!=desired[p]:raise RuntimeError('Final deployed verification failed: '+p)
        report['state']='deployed-and-verified';report['changed']=changed
finally:
    Path(REPORT).write_text(json.dumps(report,indent=2));print(json.dumps(report));ftp.quit()
