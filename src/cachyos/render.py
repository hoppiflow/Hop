from pathlib import Path
import hashlib, sys
src=Path(__file__).resolve().parent
out=Path(sys.argv[1])
digest, filename=(src.parents[1]/"SHA512SUMS").read_text().split()
template=(src/"PKGBUILD.in").read_text()
assert "_gecko="+filename.removeprefix("firefox-").removesuffix(".source.tar.xz")+"\n" in template
hashes=[digest]+[hashlib.sha512((out/name).read_bytes()).hexdigest()
                 for name in ("Hop.patch","branding.tar.gz","hop","hop.desktop","install.fish")]
(out/"PKGBUILD").write_text(template.replace("@HASHES@", "\n".join(hashes)),newline="\n")
