set -eu
cd /d/Hop/firefox-162.0.2
export PATH="/d/Hop/work/cargo/bin:$PATH"
export TMPDIR=/d/Hop/work/tmp
if [ "$1" = check ]; then
  python -V
  rustc -V
  which python git
  exit
fi
exec python mach "$@"
