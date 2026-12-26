"""Local Windows update client. Only accept Hop-signed, increasing releases."""
import hashlib, json, os, re, subprocess, sys, tempfile, time, urllib.request, zipfile, shutil
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, utils
ROOT=Path(__file__).resolve().parents[1]
PIN="6f849bae002db207accb1ceb4868e3de3017c0c784c414536710148421de7b29"
API="https://api.github.com/repos/hoppiflow/Hop/releases"
WORK=ROOT/"work"
def verify(file,sig,version):
    cert=(ROOT/"src/hop-signing.cer").read_bytes()
    if hashlib.sha256(cert).hexdigest()!=PIN: raise ValueError("Wrong signing key")
    h=hashlib.sha256(("Hop-win64:"+version+"\n").encode())
    with file.open("rb") as f:
        while block:=f.read(1048576): h.update(block)
    x509.load_der_x509_certificate(cert).public_key().verify(sig,h.digest(),padding.PKCS1v15(),utils.Prehashed(hashes.SHA256()))
def fetch(url,token,limit,out=None):
    req=urllib.request.Request(url,headers={"Accept":"application/octet-stream" if "/assets/" in url else "application/vnd.github+json","User-Agent":"Hop-updater"})
    req.add_unredirected_header("Authorization","Bearer "+token)
    class Redirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,r,fp,code,msg,headers,dest):
            if not dest.startswith("https://release-assets.githubusercontent.com/"):
                raise ValueError("Unexpected redirect")
            return super().redirect_request(r,fp,code,msg,headers,dest)
    with urllib.request.build_opener(Redirect).open(req,timeout=60) as res:
        data=bytearray()
        while block:=res.read(262144):
            limit-=len(block)
            if limit<0: raise ValueError("Oversized response")
            if out: out.write(block)
            else: data.extend(block)
        return bytes(data)
def number(v):
    if not re.fullmatch(r"v[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}",v): raise ValueError("Invalid version")
    return tuple(map(int,v[1:].split(".")))
def install(file,sig,v,root):
    if number(v)<=number((root/"native/hop.version").read_text().strip()):raise ValueError("Rollback")
    verify(file,sig,v)
    with tempfile.TemporaryDirectory(dir=root/"work") as d:
        with zipfile.ZipFile(file) as z:
            if sum(i.file_size for i in z.infolist())>1500000000:raise ValueError("Too large")
            for n in z.namelist():
                if not n.startswith("Hop/") or any(p in ("",".","..") or p.endswith((" ",".")) for p in n.split("/")) or ":" in n or "\\" in n:raise ValueError("Invalid path")
            z.extractall(d)
        stage=Path(d)/"Hop"
        if (stage/"native/hop.version").read_text().strip()!=v:raise ValueError("Version mismatch")
        for n in ("Hop.exe","native/firefox.exe","native/xul.dll","native/browser/omni.ja"):
            if not (stage/n).is_file():raise ValueError("Incomplete package")
        backup=root/"work"/("previous-"+str(time.time_ns()))
        backup.mkdir()
        moved=[]
        try:
            for n in ("native","Hop.exe"):
                (root/n).rename(backup/n)
                moved.append(n)
                (stage/n).rename(root/n)
        except Exception:
            for n in reversed(moved):
                if (root/n).exists():(root/n).rename(stage/n)
                (backup/n).rename(root/n)
            raise
def check():
    gcm=Path(r"C:\Program Files\Git\mingw64\bin\git-credential-manager.exe")
    r=subprocess.run([gcm,"get"],input="protocol=https\nhost=github.com\nusername=hoppiflow\n\n",capture_output=True,text=True,timeout=25,cwd=gcm.parent,env=dict(os.environ,GCM_INTERACTIVE="never"),creationflags=subprocess.CREATE_NO_WINDOW)
    token=dict(x.split("=",1) for x in r.stdout.splitlines() if "=" in x)["password"]
    current=number((ROOT/"native/hop.version").read_text().strip())
    candidates=[]
    for rel in json.loads(fetch(API,token,2000000)):
        if rel["draft"] or rel["prerelease"]: continue
        v=rel["tag_name"]
        try:ver=number(v)
        except ValueError:continue
        if ver>current:candidates.append((ver,v,rel))
    if not candidates:return "No newer stable Hop release"
    _,v,rel=max(candidates)
    assets={a["name"]:API+"/assets/"+str(int(a["id"])) for a in rel["assets"]}
    name="Hop-win64.zip"
    sig=fetch(assets[name+".sig"],token,512)
    with tempfile.TemporaryDirectory(dir=WORK) as tmp:
        f=Path(tmp)/name
        with f.open("wb") as out:fetch(assets[name],token,400000000,out)
        verify(f,sig,v)
        if "--check" in sys.argv:return "Verified "+v
        if len(sys.argv)>1:
            import ctypes
            k=ctypes.WinDLL("kernel32")
            k.OpenProcess.restype=ctypes.c_void_p
            handle=k.OpenProcess(0x100000,False,int(sys.argv[1]))
            if not handle or k.WaitForSingleObject(ctypes.c_void_p(handle),0xffffffff)!=0:raise RuntimeError("Browser exit not confirmed")
        install(f,sig,v,ROOT)
    return "Installed "+v
if __name__=="__main__":
    log=WORK/"update-status.txt"
    try:
        import msvcrt
        with (WORK/"update.lock").open("a+b") as lock:
            msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            status=check()
    except Exception as e:
        status="Update failed: "+type(e).__name__
    log.write_text(status)
    print(status)
    sys.exit(int(status.startswith("Update failed")))
