#!/bin/bash
set -euo pipefail
cd /build
pacman -Syu --needed --noconfirm base-devel python
useradd -m builder
chown -R builder:builder /build
source PKGBUILD
pacman -S --needed --noconfirm "${depends[@]}" "${makedepends[@]}"
printf 'PKGEXT=".pkg.tar.zst"\nCOMPRESSZST=(zstd -c -T2 -12 -)\n' >> /etc/makepkg.conf
runuser -u builder -- env HOP_JOBS=2 makepkg --cleanbuild --clean --noconfirm
test -f "hop-browser-$pkgver-$pkgrel-x86_64.pkg.tar.zst"
