"""Deploy the tested standalone MIV tracking delta, not the portal app."""
import ftplib,hashlib,io,json,os,pathlib,ssl,subprocess,tempfile,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE="13873172579e9207d70e713740a61b873bd32431"
REVIEWED="09e322a2d5775e8d0963206d5823f16c932e430d"
FILES=(".htaccess","assets/css/miv-tracking.css","assets/js/miv-tracking.js","tracking-store.php","track.php","shipments.php","assets/js/miv-shipping.js","index.php")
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
    subprocess.run(["git","diff","--exit-code",REVIEWED,"HEAD","--","standalone/miv-bundle.json","standalone/miv-tracking","scripts/build-miv-tracking.py","tests/miv-tracking-test.py"],check=True)
    baseline=json.loads(subprocess.check_output(["git","show",BASE+":standalone/miv-bundle.json"]))
    wanted={p:(ROOT/PREFIX/p).read_bytes() for p in FILES}
    old={p:baseline[PREFIX+p].encode() if PREFIX+p in baseline else None for p in FILES}
    manifest={p:digest(wanted[p]) for p in FILES}
    fingerprint=digest(json.dumps(manifest,sort_keys=True,separators=(",",":")).encode())
    print("Exact reviewed tracker payload SHA256: "+fingerprint)
    report={"mode":mode,"reviewed_commit":REVIEWED,"payload_sha256":fingerprint,"files":manifest}
    def save(state,**extra):pathlib.Path("miv-tracking-deployment-report.json").write_text(json.dumps(dict(report,state=state,**extra),indent=2))
    env=("CHIN_FTP_SERVER","CHIN_FTP_USERNAME","CHIN_FTP_PASSWORD")
    if not all(os.environ.get(k) for k in env):raise RuntimeError("Dedicated chin FTPS credentials unavailable")
    with ftplib.FTP_TLS(context=ssl.create_default_context(),timeout=60) as ftp:
        ftp.connect(os.environ[env[0]].strip(),21);ftp.login(os.environ[env[1]].strip(),os.environ[env[2]]);ftp.prot_p()
        if read(ftp,".chin-deploy-target")!=b"chin.hambelelaorganic.com":raise RuntimeError("Wrong deployment destination")
        before={p:read(ftp,p) for p in FILES}
        conflicts=[p for p in FILES if norm(before[p]) not in (norm(old[p]),norm(wanted[p]))]
        if conflicts:
            save("blocked_baseline",conflicts=conflicts)
            raise RuntimeError("Unreviewed live files: "+", ".join(conflicts))
        if mode=="check":
            save("verified_baseline");print("Exact standalone baseline verified. No files changed.");return
        # The owner approved publication of the pinned tested source.
        # FastComet scans uploads; this is not an independent malware scan claim.
        if os.environ.get("MIV_TRACKING_OWNER_APPROVED_COMMIT")!=REVIEWED:
            raise RuntimeError("Exact reviewed release approval required")
        changed=[p for p in FILES if before[p]!=wanted[p]]
        touched=[]
        with tempfile.TemporaryDirectory() as folder:
            with zipfile.ZipFile(pathlib.Path(folder)/"prior-runtime.zip","w") as z:
                for p,b in before.items():
                    if b is not None:z.writestr(p,b)
            try:
                for p in changed:
                    touched.append(p);write(ftp,p,wanted[p])
                for p in FILES:
                    if read(ftp,p)!=wanted[p]:raise RuntimeError("Final readback mismatch: "+p)
            except Exception as original:
                failed=[]
                for p in reversed(touched):
                    try:
                        if before[p] is None:
                            if read(ftp,p) is not None:ftp.delete(p)
                            if read(ftp,p) is not None:raise RuntimeError("Removal failed")
                        else:write(ftp,p,before[p])
                    except Exception:failed.append(p)
                save("rollback_incomplete" if failed else "rolled_back",failed=failed)
                if failed:raise RuntimeError("Rollback incomplete: "+", ".join(failed)) from original
                raise
        save("verified_files",changed=changed)
        print("Verified tracker release: "+str(len(changed))+" files updated.")
if __name__=="__main__":main()
