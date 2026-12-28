"""Repackage the published 0.9.6 Gecko binary with the 0.9.7 AI settings."""
import sys,zipfile
from pathlib import Path
src=Path(__file__).parent
if not (src/"hop.js").exists():src=src.parent
path=Path(sys.argv[1])
brand="chrome/browser/content/branding/"
js="chrome/browser/content/browser/browser-init.js"
css="chrome/browser/skin/classic/browser/browser.css"
tmp=path.with_suffix(".tmp")
with zipfile.ZipFile(path) as old,zipfile.ZipFile(tmp,"w",compression=zipfile.ZIP_DEFLATED) as new:
    for i in old.infolist():
        name=i.filename
        data=old.read(i)
        if name==js:
            ui=(src/"hop.js").read_bytes()
            a=b"    if(!PrivateBrowsingUtils.isWindowPrivate(window)){"
            b=b'    const head=x("hbox",box);'
            if data.count(a)!=1 or data.count(b)!=1:raise ValueError("Unexpected UI version")
            data=data[:data.index(a)]+ui[ui.index(a):ui.index(b)]+data[data.index(b):]
        if name==css:
            sheet=(src/"hop.css").read_bytes()
            data+=b"\n"+sheet[sheet.index(b"#hop-ai-dialog {"):]
        if name==brand+"hop-assistant.js":data=(src/"assistant.js").read_bytes()
        if name==brand+"hop-groq-parent.sys.mjs":data=(src/"hop-groq-parent.sys.mjs").read_bytes()
        new.writestr(i,data)
with zipfile.ZipFile(tmp) as z:
    assert not z.testzip()
    assert b"hop-ai-dialog" in z.read(css)
    assert b"hop.ai.encryptedConnection" in z.read(brand+"hop-groq-parent.sys.mjs")
    assert b"hop-key-delete" in z.read(js)
tmp.replace(path)
