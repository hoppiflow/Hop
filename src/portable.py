from pathlib import Path
import hashlib,zipfile
root=Path(__file__).resolve().parent.parent
archive=root/'Hop-162.0.2-win64.zip'
items=[root/'Hop.exe',root/'START.md']+[p for p in (root/'native').rglob('*') if p.is_file()]
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=2) as z:
 for p in items:
  z.write(p,'Hop/'+p.relative_to(root).as_posix())
with zipfile.ZipFile(archive) as z:
 assert z.testzip() is None
 assert {'Hop/native/xul.dll','Hop/native/browser/omni.ja','Hop/Hop.exe'}<=set(z.namelist())
with archive.open('rb') as f:
 digest=hashlib.file_digest(f,'sha256').hexdigest()
archive.with_suffix('.sha256').write_text(digest+'  '+archive.name+'\n')
print(archive,len(items),archive.stat().st_size,digest)
