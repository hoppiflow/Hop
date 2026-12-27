#!/bin/bash
# Disposable CachyOS container, no credentials. Stand in for private GitHub.
set -euo pipefail
pacman -Syu --noconfirm --needed fish sudo curl
useradd -m tester
echo 'tester ALL=(root) NOPASSWD: /usr/bin/pacman' >/etc/sudoers.d/hop-test
mkdir -p /tmp/tools
export PATH=/tmp/tools:$PATH
cat >/tmp/tools/gh <<'SH'
#!/bin/bash
if [[ $1 == auth ]]; then echo dummy; exit; fi
if test -f /tmp/mock-timeout; then
  echo x >>/tmp/tries
  echo 'dial tcp 140.82.121.5:443: i/o timeout' >&2
  exit 1
fi
if test -f /tmp/mock-404; then echo 'gh: Not Found (HTTP 404)' >&2; exit 1; fi
cat /tmp/metadata
SH
cat >/tmp/tools/sudo <<'SH'
#!/bin/bash
test "$1" = pacman || exit 1
shift
exec /usr/bin/sudo /usr/bin/pacman --noconfirm "$@"
SH
cat >/tmp/tools/curl <<'SH'
#!/bin/bash
cat >/dev/null
while [[ $# -gt 0 && $1 != --output ]]; do shift; done
test -n "$2"
echo called >>/tmp/requests
if [[ -f /tmp/truncate ]]; then head -c 5 /tmp/payload >"$2"; exit 18; fi
if [[ -f /tmp/corrupt ]]; then echo corrupt >"$2"; exit; fi
test "$(stat -c %s "$2")" = 5 || exit 15
tail -c +6 /tmp/payload >>"$2"
SH
chmod +x /tmp/tools/*
run() { runuser -u tester -- env PATH="$PATH" fish -N /repo/src/cachyos/install.fish "$@"; }
if [[ "$1" == fixture ]]; then
  echo 'Fixture only. No Hop benchmark.'
  mkdir -p /tmp/sample/usr/share/hop-test
  echo demo >/tmp/sample/usr/share/hop-test/flag
  printf 'pkgname = hop-browser\npkgbase = hop-browser\npkgver = 0.9.4-3\npkgdesc = Installer test fixture\nsize = 5\narch = x86_64\n' >/tmp/sample/.PKGINFO
  package=/tmp/hop-browser-0.9.4-3-x86_64.pkg.tar.zst
  tar --zstd -C /tmp/sample -cf "$package" .PKGINFO usr
else
  package=$(echo /repo/dist/*.pkg.tar.zst)
  test -f "$package"
fi
ln -s "$package" /tmp/payload
bytes=$(stat -c %s "$package")
sha=$(sha256sum <"$package" | cut -d' ' -f1)
touch /tmp/mock-timeout
if run > /tmp/response 2>&1; then exit 1; fi
grep -F 'Нет ответа от api.github.com' /tmp/response
test "$(wc -l </tmp/tries)" = 3
rm /tmp/mock-timeout
touch /tmp/mock-404
if run > /tmp/response 2>&1; then exit 1; fi
grep -F 'GitHub вернул 404' /tmp/response
rm /tmp/mock-404
touch /tmp/metadata
if run; then exit 1; fi
printf '%s\t1\t%s\tsha256:%s\n' "$(basename "$package")" "$bytes" "$sha" >/tmp/metadata
if [[ "$1" == fixture ]]; then
  test "$(run --probe)" = "AVAILABLE 0.9.4-3"
  if run --update 0.9.4-2 123; then exit 1; fi
  test ! -f /tmp/requests
  touch /tmp/corrupt
  if run; then exit 1; fi
  rm /tmp/corrupt
  touch /tmp/truncate
  if run; then exit 1; fi
  rm /tmp/truncate
else
  cache=/home/tester/.cache/hop-browser
  install -d -o tester -g tester "$cache"
  cp "$package" "$cache/"
fi
start=$(date +%s%3N)
run
elapsed=$(( $(date +%s%3N) - start ))
pacman -Q hop-browser
test "$(run --probe)" = CURRENT
run
if [[ "$1" == fixture ]]; then
  test "$(wc -l </tmp/requests)" = 3
  test -f /usr/share/hop-test/flag
else
  test ! -f /tmp/requests
  test -x /usr/bin/hop
  test -s /usr/share/applications/hop.desktop
  test -s /usr/share/icons/hicolor/128x128/apps/hop.png
  runuser -u tester -- hop --version
  runuser -u tester -- timeout 90 hop --headless --screenshot /home/tester/hop.png about:blank
  test -s /home/tester/hop.png
  printf 'CachyOS x86_64, Fish. Package size %s bytes. Cached install including dependency resolution and downloads %s ms. Release metadata simulated, browser download excluded.\n' "$bytes" "$elapsed" >/out/metrics.txt
  cat /out/metrics.txt
fi
profile=/home/tester/.config/hop/profile
mkdir -p "$profile"
touch "$profile/test-marker"
pacman -R --noconfirm hop-browser
test -f "$profile/test-marker"
mkdir -p "/tmp/local pkg"
cp "$package" "/tmp/local pkg/"
(cd "/tmp/local pkg" && sha256sum *.pkg.tar.zst >SHA256SUMS)
rm /tmp/tools/gh
runuser -u tester -- env PATH="$PATH" fish -N /repo/src/cachyos/install.fish "/tmp/local pkg/"*.pkg.tar.zst
pacman -Q hop-browser
echo 'CachyOS tests OK'
