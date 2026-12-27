from pathlib import Path
from mascots import mapping
import hashlib,shutil,tarfile
root=Path(__file__).resolve().parents[1]
src=root/"src/cachyos"
out=root/"work/hop-cachyos"
out.mkdir(exist_ok=True)
for f in ("hop","hop.desktop","install.sh"):
 (out/f).write_text((src/f).read_text(),newline="\n")
shutil.copyfile(root/"Hop.patch",out/"Hop.patch")
brand=root/"firefox-162.0.2/browser/branding/unofficial"
with tarfile.open(out/"branding.tar.gz","w:gz") as t:
 for path in mapping:t.add(root/"firefox-162.0.2"/path,"artwork/"+path)
 for f in [*brand.glob("content/hop-*"),*brand.glob("default*.png"),*brand.glob("content/about-logo*"),*brand.glob("content/*wordmark.svg")]:
  t.add(f,"branding/"+f.relative_to(brand).as_posix())
sums=[(root/"SHA512SUMS").read_text().split()[0]]
for f in ("Hop.patch","branding.tar.gz","hop","hop.desktop"):
 sums.append(hashlib.sha512((out/f).read_bytes()).hexdigest())
(out/"PKGBUILD").write_text((src/"PKGBUILD.in").read_text().replace("@HASHES@","\n".join(sums)),newline="\n")
with tarfile.open(root/"Hop-0.9.0-CachyOS.tar.gz","w:gz") as t:
 for f in ("PKGBUILD","Hop.patch","branding.tar.gz","hop","hop.desktop","install.sh"):
  i=t.gettarinfo(str(out/f),"hop-cachyos/"+f)
  i.mode=0o755 if f in ("hop","install.sh") else 0o644
  with (out/f).open("rb") as h:t.addfile(i,h)
