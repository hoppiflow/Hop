from pathlib import Path
import subprocess
root=Path(__file__).resolve().parents[1]
paths=sorted([root/"native",*(root/"native").rglob("*")],key=lambda p:-len(p.parts))
with (root/"work/hop-files.nsh").open("w",encoding="utf-8-sig") as f:
 for p in paths:
  cmd="RMDir" if p.is_dir() else "Delete"
  print(f'{cmd} "$INSTDIR\\{p.relative_to(root)}"',file=f)
subprocess.run([root/"work/state/nsis/bin/makensis.exe","/V2",root/"src/setup.nsi"],check=True,cwd=root)
