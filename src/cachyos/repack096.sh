#!/bin/bash
set -euo pipefail
cd /build
pacman -Syu --noconfirm --needed base-devel python
echo 'e388c90029266cd470fee7097602623033d75947a3e4f4ea91948fee7973acfe  base.pkg.tar.zst' | sha256sum -c
useradd -m builder
chown -R builder:builder /build
# Reuse only the verified Gecko runtime and icons. Refresh all launcher files.
runuser -u builder -- bash -e <<'BUILD'
mkdir runtime
bsdtar -xf base.pkg.tar.zst -C runtime opt/hop usr/share/icons
python repack096.py runtime/opt/hop/browser/omni.ja
sed -n '1,/^options=/p' PKGBUILD.in | sed '/^makedepends=/d;s/^options=.*/options=(!strip !debug)/' >PKGBUILD
cat >>PKGBUILD <<'END'
package() {
  cp -a "$startdir/runtime/." "$pkgdir/"
  install -Dm644 "$startdir/install.fish" "$pkgdir/opt/hop/hop-update.fish"
  install -Dm755 "$startdir/hop" "$pkgdir/usr/bin/hop"
  install -Dm644 "$startdir/hop.desktop" "$pkgdir/usr/share/applications/hop.desktop"
}
END
makepkg -d --noconfirm
BUILD
test -s hop-browser-0.9.6-1-x86_64.pkg.tar.zst
