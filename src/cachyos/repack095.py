"""Build the 0.9.5 chrome-only update from the exact published Linux binary."""
from pathlib import Path
import hashlib, zipfile, sys

base=Path(__file__).parent
def change(name,data):
    if name=="chrome/browser/content/browser/browser-init.js":
        ui=(base/"hop.js").read_bytes()
        start=ui.index(b"  // Hop rolling releases.")
        marker=b"  let panel, status, detail, meter, interval, policy, busy=false;"
        head=b'    const head=x("hbox",box);'
        if data.count(marker)!=1 or data.count(head)!=1 or b"setupHopReleases" in data:
            raise ValueError("Unexpected base JS")
        data=data.replace(marker,ui[start:ui.index(marker)]+marker)
        data=data.replace(head,b'    addHopReleases?.(box);\n'+head)
    if name=="chrome/browser/skin/classic/browser/browser.css":
        css=(base/"hop.css").read_bytes()
        data+=b'\n'+css[css.index(b'#hop-update-badge:not'):]
    return data

def update(path):
    tmp=path.with_suffix(".tmp")
    with zipfile.ZipFile(path) as old, zipfile.ZipFile(tmp,"w",compression=zipfile.ZIP_DEFLATED) as new:
        for i in old.infolist():
            new.writestr(i,change(i.filename,old.read(i)))
    with zipfile.ZipFile(tmp) as z:
        assert not z.testzip()
        assert b"hop-update-badge" in z.read("chrome/browser/content/browser/browser-init.js")
        assert b"hop-update-badge" in z.read("chrome/browser/skin/classic/browser/browser.css")
    tmp.replace(path)

if __name__=="__main__":
    update(Path(sys.argv[1]))
