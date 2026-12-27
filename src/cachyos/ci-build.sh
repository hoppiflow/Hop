#!/bin/bash
set -euo pipefail
cd /build
pacman -Syu --needed --noconfirm base-devel python
useradd -m builder
chown -R builder:builder /build
source PKGBUILD
pacman -S --needed --noconfirm "${depends[@]}" "${makedepends[@]}"
printf 'PKGEXT=".pkg.tar.zst"\nCOMPRESSZST=(zstd -c -T2 -12 -)\n' >> /etc/makepkg.conf
# Keep the compiler cache outside makepkg's clean source tree.
export SCCACHE_DIR=/build/.sccache SCCACHE_CACHE_SIZE=3G
export HOP_JOBS=$(nproc)
if (( HOP_JOBS > 4 )); then HOP_JOBS=4; fi
if [[ -f /sys/fs/cgroup/memory.max ]]; then
  limit=$(cat /sys/fs/cgroup/memory.max)
  if [[ $limit =~ ^[0-9]+$ ]]; then
    cap=$((limit / 3221225472))
    if (( cap < 1 )); then cap=1; fi
    if (( HOP_JOBS > cap )); then HOP_JOBS=$cap; fi
  fi
fi
echo "Parallel jobs: $HOP_JOBS"
runuser -u builder -- makepkg --cleanbuild --clean --noconfirm
test -f "hop-browser-$pkgver-$pkgrel-x86_64.pkg.tar.zst"
