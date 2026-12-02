"""Targeted release for the already-sent RSVP. Never creates or resends employee records."""
import ftplib,hashlib,io,json,os,pathlib,socket,ssl,subprocess,tempfile,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
PREVIOUS="5d4317bb44f7d3631484c7049da7439314879f0b"
POPUP_BASE="2203e21c2aeef19031ba89426839637c5cda8ae9"
SERVICE="shared/acknowledgments/Service.php"
POPUP="assets/js/acknowledgments-popup.js"
COMM="assets/js/ack-communication.js"
SERVICE_SHA="a9217d6b8260d86e3fdedda5a5702dbefa81cce2ec1c8ef9d576d5b9ef215877"
COMM_SHA="d9c5025d121e2d549b1f9196a017865d5996e1b5d108e3f6454990417291f964"
FILES=(SERVICE,POPUP)
def git(*args):return subprocess.check_output(["git",*args],cwd=ROOT)
def sha(b):return hashlib.sha256(b).hexdigest()
def norm(b):return b.replace(b"\r\n",b"\n")
def read(ftp,p):
    b=io.BytesIO();ftp.retrbinary("RETR "+p,b.write);return b.getvalue()
def put(ftp,p,b):
    ftp.storbinary("STOR "+p,io.BytesIO(b))
    if read(ftp,p)!=b:raise RuntimeError("Readback failed: "+p)
def patched(path,live,base):
    """Apply only the reviewed change to the known deployed version; prove reverse restores bytes."""
    delta=git("diff","--no-ext-diff","--binary",base,"HEAD","--",path)
    if not delta:raise RuntimeError("No reviewed delta: "+path)
    with tempfile.TemporaryDirectory() as td:
        root=pathlib.Path(td);p=root/path;p.parent.mkdir(parents=True);p.write_bytes(norm(live))
        def apply(*opts):subprocess.run(["git","apply","--whitespace=nowarn",*opts,"-"],input=delta,cwd=root,check=True)
        apply("--check");apply()
        candidate=p.read_bytes()
        apply("--reverse","--check");apply("--reverse")
        if p.read_bytes()!=norm(live):raise RuntimeError("Reverse verification failed")
        if b"\r\n" in live and live.replace(b"\r\n",b"").count(b"\n")==0:candidate=candidate.replace(b"\n",b"\r\n")
        return candidate
def main():
    host=os.environ["FTP_SERVER"];canonical="s11745.sgp1.stableserver.net"
    if set(socket.gethostbyname_ex(host)[2]) & set(socket.gethostbyname_ex(canonical)[2]):host=canonical
    report={"state":"checking","commit":git("rev-parse","HEAD").decode().strip()}
    def save():pathlib.Path("berry-popup-priority-report.json").write_text(json.dumps(report,indent=2));print(json.dumps(report))
    try:
        with ftplib.FTP_TLS(host,context=ssl.create_default_context(),timeout=45) as ftp:
            ftp.login(os.environ["FTP_USERNAME"],os.environ["FTP_PASSWORD"]);ftp.prot_p()
            before={p:read(ftp,p) for p in FILES};comm=read(ftp,COMM)
            report["before"]={p:sha(b) for p,b in before.items()}
            if sha(before[SERVICE])!=SERVICE_SHA or sha(comm)!=COMM_SHA:raise RuntimeError("Approved live RSVP source changed; nothing uploaded")
            expected_popup=git("show",POPUP_BASE+":"+POPUP)
            if norm(before[POPUP])!=norm(expected_popup):
                # A later tracked version is acceptable only if it is identified and the narrow patch applies cleanly.
                match=None
                for ref in git("log","--all","--format=%H","--",POPUP).decode().splitlines():
                    cp=subprocess.run(["git","show",ref+":"+POPUP],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
                    if cp.returncode==0 and norm(cp.stdout)==norm(before[POPUP]):match=ref;break
                if not match:raise RuntimeError("Unknown live popup source; nothing uploaded")
                report["live_popup_commit"]=match
            else:report["live_popup_commit"]=POPUP_BASE
            wanted={SERVICE:patched(SERVICE,before[SERVICE],PREVIOUS),POPUP:patched(POPUP,before[POPUP],POPUP_BASE)}
            # Run the focused real-service and browser tests with the exact reconciled runtime bytes.
            with tempfile.TemporaryDirectory() as td:
                root=pathlib.Path(td)
                subprocess.run(["git","archive","--format=tar","-o",td+"/base.tar",POPUP_BASE],cwd=ROOT,check=True)
                source=root/"source";source.mkdir()
                subprocess.run(["tar","-xf",td+"/base.tar","-C",str(source)],check=True)
                for p,b in {**wanted,COMM:comm}.items():(source/p).write_bytes(b)
                for p in ["tests/berry-rsvp.php","tests/berry-popup-priority.cjs"]:(source/p).write_bytes((ROOT/p).read_bytes())
                subprocess.run(["php","-l",str(source/SERVICE)],check=True)
                subprocess.run(["node","--check",str(source/POPUP)],check=True)
                subprocess.run(["php","tests/berry-rsvp.php"],cwd=source,check=True)
                subprocess.run(["node","tests/berry-popup-priority.cjs"],cwd=source,check=True)
            report["state"]="tested"
            report["target"]={p:sha(b) for p,b in wanted.items()}
            with zipfile.ZipFile("berry-popup-priority-backup.zip","w",zipfile.ZIP_DEFLATED) as z:
                for p,b in before.items():z.writestr(p,b)
                z.writestr("manifest.json",json.dumps(report))
            touched=[]
            try:
                for p in FILES:
                    if read(ftp,p)!=before[p]:raise RuntimeError("Concurrent edit: "+p)
                    touched.append(p);put(ftp,p,wanted[p])
                for p in FILES:
                    if read(ftp,p)!=wanted[p]:raise RuntimeError("Final readback mismatch: "+p)
            except Exception:
                for p in reversed(touched):
                    current=read(ftp,p)
                    if current==before[p]:continue
                    if not wanted[p].startswith(current):raise RuntimeError("Concurrent edit prevents safe rollback: "+p)
                    put(ftp,p,before[p])
                report["state"]="rolled-back";raise
            report["state"]="deployed-and-verified"
    finally:save()
if __name__=="__main__":main()
