"""Package UI-only changes over the pinned 0.9.5 Linux runtime."""
import sys,zipfile
from pathlib import Path
src=Path(__file__).parent
if not (src/"hop.js").exists():src=src.parent
brand="chrome/browser/content/branding/"
js="chrome/browser/content/browser/browser-init.js"
css="chrome/browser/skin/classic/browser/browser.css"

def between(source,start,end):
    a=source.index(start)
    return source[a:source.index(end,a)]

def update(path):
    tmp=path.with_suffix(".tmp")
    ui=(src/"hop.js").read_bytes()
    with zipfile.ZipFile(path) as old, zipfile.ZipFile(tmp,"w",compression=zipfile.ZIP_DEFLATED) as new:
        for i in old.infolist():
            name=i.filename
            data=old.read(i)
            if name==js:
                if b"registerHopGroq" in data:raise ValueError("Already patched")
                for start,end in [(b"  const groq=ChromeUtils",b"  let panel, status"),
                                  (b"    if(!PrivateBrowsingUtils.isWindowPrivate(window)){",b'    const head=x("hbox",box);')]:
                    if data.count(end)!=1:raise ValueError("Base mismatch")
                    data=data.replace(end,between(ui,start,end)+end)
            elif name==css:
                sheet=(src/"hop.css").read_bytes()
                data+=b"\n"+sheet[sheet.index(b"#hop-body :is(#hop-key,"):]
            elif name==brand+"aboutDialog.css":
                sheet=(src/"start.css").read_bytes()
                data+=b"\n"+sheet[sheet.index(b"#hop-chat #hop-groq-key"):]
            elif name==brand+"hop-assistant.js":
                data=(src/"assistant.js").read_bytes()
            new.writestr(i,data)
        for side in ["parent","child"]:
            name="hop-groq-"+side+".sys.mjs"
            new.writestr(brand+name,(src/name).read_bytes())
    with zipfile.ZipFile(tmp) as z:
        assert not z.testzip()
        assert b"registerHopGroq" in z.read(js)
        assert b"hop-key-delete" in z.read(css)
        assert b"HopQuestion" in z.read(brand+"hop-assistant.js")
    tmp.replace(path)

if __name__=="__main__":update(Path(sys.argv[1]))
