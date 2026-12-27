import sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import update
from cryptography.exceptions import InvalidSignature
z=update.ROOT/"Hop-162.0.2-win64.zip"
sig=Path(str(z)+".sig").read_bytes()
v="v0.9.6"
def rejects(kind,fn):
    try:fn()
    except kind:return
    raise AssertionError("Unexpected acceptance")
with tempfile.TemporaryDirectory(dir=update.WORK) as d:
    p=Path(d)
    (p/"work").mkdir()
    (p/"native").mkdir()
    (p/"native/hop.version").write_text("v0.5.0")
    (p/"Hop.exe").write_text("old")
    rejects(InvalidSignature,lambda:update.verify(p/"Hop.exe",sig,v))
    rejects(InvalidSignature,lambda:update.verify(z,sig,"v0.9.7"))
    rejects(InvalidSignature,lambda:update.verify(z,bytes(len(sig)),v))
    for path in ["Hop/native/../file","Hop/native/NUL","Hop/native/a:b","Hop/extra.exe"]:
        rejects(ValueError,lambda:update.validate_paths([path]))
    rejects(ValueError,lambda:update.validate_paths(["Hop/native/X","Hop/native/x"]))
    for ver in ("163.0","162.0.2"):
        (p/"native/platform.ini").write_text("[Build]\nMilestone="+ver)
        (p/"native/application.ini").write_text("[App]\nVersion="+ver)
        if ver=="163.0":
            rejects(ValueError,lambda:update.install(z,sig,v,p))
            assert (p/"Hop.exe").read_text()=="old"
    update.install(z,sig,v,p)
    assert (p/"Hop.exe").read_bytes()==(update.ROOT/"Hop.exe").read_bytes()
    rejects(ValueError,lambda:update.install(z,sig,v,p))
    rejects(ValueError,lambda:update.install(z,sig,"v0.5.0",p))
    print("Signed upgrade, content, version, signature, replay and downgrade checks passed")
