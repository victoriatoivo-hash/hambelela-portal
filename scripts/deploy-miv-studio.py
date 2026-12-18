"""Deploy the tested standalone MIV tracking delta, not the portal app."""
import ftplib,hashlib,io,json,os,pathlib,ssl,subprocess,tempfile,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE="a5f8351e1859cb0fc0216c35313219b5221f2b11"
FILES=("api.php","assets/js/miv-shipping.js","tracking-store.php","assets/js/studio-pdf-4.2.1.js","assets/css/studio.css","assets/css/studio-shell.css","assets/js/studio.js",
       "studio-state.php","studio.php","planner-state.php","shipments.php","track.php","index.php","planner.php")
DEPENDENCIES=("assets/css/miv-shipping.css",)
PREFIX="standalone/miv/"
def read(ftp,p):
    b=io.BytesIO()
    try:ftp.retrbinary("RETR "+p,b.write)
    except ftplib.error_perm as e:
        if str(e).startswith("550"):return None
        raise
    return b.getvalue()
def digest(b):return hashlib.sha256(b).hexdigest() if b is not None else None
def norm(b):return b.replace(b"\r\n",b"\n") if b is not None else None
def write(ftp,p,b):
    ftp.storbinary("STOR "+p,io.BytesIO(b))
    if read(ftp,p)!=b:raise RuntimeError("Readback failed: "+p)
def main():
    mode=os.environ.get("MIV_TRACKING_MODE","check")
    if mode not in ("check","deploy"):raise RuntimeError("Invalid mode")
    reviewed=os.environ["MIV_TRACKING_OWNER_APPROVED_COMMIT"]
    subprocess.run(["git","diff","--exit-code",reviewed,"HEAD","--","standalone/miv-bundle.json","scripts/build-miv-tracking.py","standalone/miv-tracking","scripts/deploy-miv-studio.py","standalone/miv-studio","tests/miv-studio.cjs"],check=True)
    wanted={p:(ROOT/PREFIX/p).read_bytes() for p in FILES}
    if digest(wanted["assets/js/studio-pdf-4.2.1.js"])!="e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54":
        raise RuntimeError("Unexpected PDF library")
    with tempfile.TemporaryDirectory() as td:
        tmp=pathlib.Path(td)
        baseline=json.loads(subprocess.check_output(["git","show",BASE+":standalone/miv-bundle.json"]))
        for p,c in baseline.items():
            if p.startswith(PREFIX):
                q=tmp/p;q.parent.mkdir(parents=True,exist_ok=True);q.write_text(c,encoding="utf-8")
        overlay="standalone/miv-tracking/"
        names=subprocess.check_output(["git","ls-tree","-r","--name-only",BASE,overlay,"standalone/miv-studio/"]).decode().splitlines()
        for p in names+["scripts/build-miv-tracking.py","standalone/miv-bundle.json"]:
            q=tmp/p;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(subprocess.check_output(["git","show",BASE+":"+p]))
        subprocess.run(["python3",str(tmp/"scripts/build-miv-tracking.py")],check=True)
        subprocess.run(["node",str(tmp/"standalone/miv-studio/build.cjs")],check=True)
        old={p:((tmp/PREFIX/p).read_bytes() if (tmp/PREFIX/p).is_file() else None) for p in FILES+DEPENDENCIES}
    manifest={p:digest(wanted[p]) for p in FILES}
    fingerprint=digest(json.dumps(manifest,sort_keys=True,separators=(",",":")).encode())
    print("Exact reviewed Studio payload SHA256: "+fingerprint)
    report={"mode":mode,"reviewed_commit":reviewed,"payload_sha256":fingerprint,"files":manifest}
    def save(state,**extra):pathlib.Path("miv-tracking-deployment-report.json").write_text(json.dumps(dict(report,state=state,**extra),indent=2))
    env=("CHIN_FTP_SERVER","CHIN_FTP_USERNAME","CHIN_FTP_PASSWORD")
    if not all(os.environ.get(k) for k in env):raise RuntimeError("Dedicated chin FTPS credentials unavailable")
    with ftplib.FTP_TLS(context=ssl.create_default_context(),timeout=60) as ftp:
        ftp.connect(os.environ[env[0]].strip(),21);ftp.login(os.environ[env[1]].strip(),os.environ[env[2]]);ftp.prot_p()
        if read(ftp,".chin-deploy-target")!=b"chin.hambelelaorganic.com":raise RuntimeError("Wrong deployment destination")
        before={p:read(ftp,p) for p in FILES}
        conflicts=[p for p in FILES if norm(before[p]) not in (norm(old[p]),norm(wanted[p]))]
        conflicts.extend(p for p in DEPENDENCIES if norm(read(ftp,p))!=norm(old[p]))
        if conflicts:
            save("blocked_baseline",conflicts=conflicts)
            raise RuntimeError("Unreviewed live files: "+", ".join(conflicts))
        if mode=="check":
            save("verified_baseline");print("Exact standalone baseline verified. No files changed.");return
        # The owner approved publication of the pinned tested source.
        # FastComet scans uploads; this is not an independent malware scan claim.
        changed=[p for p in FILES if before[p]!=wanted[p]]
        touched=[]
        with tempfile.TemporaryDirectory() as folder:
            with zipfile.ZipFile(pathlib.Path(folder)/"prior-runtime.zip","w") as z:
                for p,b in before.items():
                    if b is not None:z.writestr(p,b)
            try:
                for p in changed:
                    staged=str(pathlib.PurePosixPath(p).with_name('.studio-'+os.urandom(10).hex()+pathlib.Path(p).suffix))
                    try:
                        write(ftp,staged,wanted[p])
                        if read(ftp,p)!=before[p]:raise RuntimeError('Concurrent edit to '+p)
                        touched.append(p)
                        ftp.rename(staged,p)
                    finally:
                        try:ftp.delete(staged)
                        except ftplib.error_perm as e:
                            if not str(e).startswith('550'):raise
                for p in FILES:
                    if read(ftp,p)!=wanted[p]:raise RuntimeError("Final readback mismatch: "+p)
            except Exception as original:
                failed=[]
                for p in reversed(touched):
                    try:
                        current=read(ftp,p)
                        if current==before[p]:continue
                        if current!=wanted[p]:raise RuntimeError('Unexpected concurrent change')
                        if before[p] is None:
                            ftp.delete(p)
                            if read(ftp,p) is not None:raise RuntimeError("Removal failed")
                        else:write(ftp,p,before[p])
                    except Exception:failed.append(p)
                save("rollback_incomplete" if failed else "rolled_back",failed=failed)
                if failed:raise RuntimeError("Rollback incomplete: "+", ".join(failed)) from original
                raise
        save("verified_files",changed=changed)
        print("Verified Studio release: "+str(len(changed))+" files updated.")
if __name__=="__main__":main()
