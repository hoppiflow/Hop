"""Local Windows update client. Only accept Hop-signed, increasing releases."""
import configparser
from pathlib import PureWindowsPath
import hashlib, json, os, re, subprocess, sys, tempfile, time, urllib.request, zipfile, shutil
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, utils
FROZEN=getattr(sys,"frozen",False)
ROOT=Path(sys.executable if FROZEN else __file__).resolve().parents[1]
APP=Path(sys.executable).parent if FROZEN and sys.argv[1:2]==["--probe"] else ROOT/"native"
PIN="6f849bae002db207accb1ceb4868e3de3017c0c784c414536710148421de7b29"
API="https://api.github.com/repos/hoppiflow/Hop/releases"
WORK=ROOT/"work"
def verify(file,sig,version):
    cert=Path(__file__).with_name("hop-signing.cer").read_bytes()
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
def release_version(value):
    if not re.fullmatch(r"[0-9]{1,5}(?:\.[0-9]{1,5}){1,3}",value):
        raise ValueError("Invalid Gecko release")
    parts=tuple(map(int,value.split(".")))
    return parts+(0,)*(4-len(parts))

def engine(root, app=None):
    def read(name,section,key):
        parser=configparser.ConfigParser(interpolation=None)
        parser.read((app or root/"native")/name,encoding="utf-8-sig")
        return parser[section][key]
    version=read("platform.ini","Build","Milestone")
    if version!=read("application.ini","App","Version"):
        raise ValueError("Inconsistent Gecko metadata")
    return release_version(version)

def monitor():
    url="https://product-details.mozilla.org/1.0/firefox_versions.json"
    try:
        with urllib.request.urlopen(url,timeout=12) as res:
            if res.geturl()!=url: raise ValueError("Redirect")
            raw=res.read(65537)
            if len(raw)>65536: raise ValueError("Size")
            latest=json.loads(raw)["LATEST_FIREFOX_VERSION"]
        behind=release_version(latest)>engine(ROOT,APP)
        status="Mozilla Firefox "+latest+(" - Gecko upgrade required" if behind else " - no newer release detected")
    except Exception:
        behind=True
        status="Cannot verify current Firefox release"
    (WORK/"gecko-status.txt").write_text(status)
    if behind:print("GECKO_UNKNOWN" if status.startswith("Cannot") else "GECKO_OLD")

def validate_paths(names):
    seen=set()
    for n in names:
        if not (n.startswith("Hop/native/") or n in ("Hop/Hop.exe","Hop/START.md")):
            raise ValueError("Unexpected package entry")
        if n.casefold() in seen or any(p in ("",".","..") or p.endswith((" ",".")) or PureWindowsPath(p).is_reserved() for p in n.split("/")) or re.search(r'[\\:<>"|?*\x00-\x1f]',n):
            raise ValueError("Invalid path")
        seen.add(n.casefold())

def install(file,sig,v,root):
    if number(v)<=number((root/"native/hop.version").read_text().strip()):raise ValueError("Rollback")
    verify(file,sig,v)
    with tempfile.TemporaryDirectory(dir=root/"work") as d:
        with zipfile.ZipFile(file) as z:
            if sum(i.file_size for i in z.infolist())>1500000000:raise ValueError("Too large")
            validate_paths(z.namelist())
            z.extractall(d)
        stage=Path(d)/"Hop"
        if (stage/"native/hop.version").read_text().strip()!=v:raise ValueError("Version mismatch")
        for n in ("Hop.exe","native/firefox.exe","native/xul.dll","native/browser/omni.ja"):
            if not (stage/n).is_file():raise ValueError("Incomplete package")
        if engine(stage)<engine(root):raise ValueError("Gecko rollback")
        (stage/"native/browser/.purgecaches").touch()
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
def credential():
    gh=Path(r"C:\Program Files\GitHub CLI\gh.exe")
    if gh.is_file():
        proc=subprocess.run([gh,"auth","token","--hostname","github.com"],capture_output=True,timeout=15,creationflags=subprocess.CREATE_NO_WINDOW)
        if proc.returncode==0 and proc.stdout.strip():return proc.stdout.decode().strip()
    gcm=Path(r"C:\Program Files\Git\mingw64\bin\git-credential-manager.exe")
    r=subprocess.run([gcm,"get"],input="protocol=https\nhost=github.com\nusername=hoppiflow\n\n",capture_output=True,text=True,timeout=25,cwd=gcm.parent,env=dict(os.environ,GCM_INTERACTIVE="never"),creationflags=subprocess.CREATE_NO_WINDOW)
    return dict(x.split("=",1) for x in r.stdout.splitlines() if "=" in x)["password"]
def check():
    token=credential()
    current=number((APP/"hop.version").read_text().strip())
    candidates=[]
    for rel in json.loads(fetch(API,token,2000000)):
        if rel["draft"] or rel["prerelease"]: continue
        v=rel["tag_name"]
        try:ver=number(v)
        except ValueError:continue
        names={a["name"] for a in rel["assets"]}
        if ver>current and {"Hop-win64.zip","Hop-win64.zip.sig"}<=names:candidates.append((ver,v,rel))
    if not candidates:return "CURRENT"
    _,v,rel=max(candidates)
    if "--probe" in sys.argv:return "AVAILABLE "+v
    if sys.argv[1:2]==["--update"] and sys.argv[2]!=v:raise ValueError("Release changed")
    assets={a["name"]:API+"/assets/"+str(int(a["id"])) for a in rel["assets"]}
    name="Hop-win64.zip"
    sig=fetch(assets[name+".sig"],token,512)
    if sys.argv[1:2]==["--update"]:
        if not FROZEN:raise ValueError("Use packaged updater")
        pid=int(sys.argv[3])
        if pid<=0:raise ValueError("Invalid process")
        f=WORK/(v+".zip")
        if not f.exists():
            part=f.with_suffix(".part")
            with part.open("wb") as out:fetch(assets[name],token,400000000,out)
            part.replace(f)
        try:verify(f,sig,v)
        except Exception:
            f.unlink(missing_ok=True)
            raise
        f.with_suffix(".sig").write_bytes(sig)
        helper=WORK/"HopApply.exe"
        shutil.copyfile(sys.executable,helper)
        subprocess.Popen([helper,"--apply",v,str(pid)],cwd=WORK,
            stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,env=dict(os.environ,PYINSTALLER_RESET_ENVIRONMENT="1"))
        return "STAGED "+v
    return "AVAILABLE "+v

def apply():
    import ctypes
    v=sys.argv[2]
    number(v)
    pid=int(sys.argv[3])
    k=ctypes.WinDLL("kernel32")
    k.OpenProcess.restype=ctypes.c_void_p
    h=k.OpenProcess(0x100000,False,pid)
    if not h or k.WaitForSingleObject(ctypes.c_void_p(h),0xffffffff)!=0:
        raise RuntimeError("Browser exit not confirmed")
    f=WORK/(v+".zip")
    install(f,f.with_suffix(".sig").read_bytes(),v,ROOT)
    f.unlink(missing_ok=True)
    f.with_suffix(".sig").unlink(missing_ok=True)
    return "INSTALLED "+v

if __name__=="__main__":
    WORK.mkdir(exist_ok=True)
    log=WORK/"update-status.txt"
    try:
        import msvcrt
        applying=sys.argv[1:2]==["--apply"]
        with (WORK/("apply.lock" if applying else "update.lock")).open("a+b") as lock:
            msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            if applying:status=apply()
            else:
                if "--probe" in sys.argv:monitor()
                status=check()
    except Exception as e:
        status="ERROR "+type(e).__name__
    log.write_text(status)
    print(status)
    sys.exit(int(status.startswith("ERROR")))
