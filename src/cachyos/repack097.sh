#!/bin/bash
set -euo pipefail
cd /build
pacman -Syu --noconfirm --needed base-devel python
echo '94137b7fa6a3cef5d24c681d646e7b896931f22725c50864da9a0d50058f1369  base.pkg.tar.zst' | sha256sum -c
useradd -m builder
chown -R builder:builder /build
# Reuse only the verified Gecko runtime and icons. Refresh all launcher files.
runuser -u builder -- bash -e <<'BUILD'
mkdir runtime
bsdtar -xf base.pkg.tar.zst -C runtime opt/hop usr/share/icons
python repack097.py runtime/opt/hop/browser/omni.ja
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
test -s hop-browser-0.9.7-1-x86_64.pkg.tar.zst
