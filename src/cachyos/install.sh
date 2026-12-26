#!/bin/bash
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
if (( EUID == 0 )); then echo 'Run as your regular user.' >&2; exit 1; fi
if ! command -v makepkg >/dev/null; then echo 'Install base-devel first.' >&2; exit 1; fi
exec makepkg --syncdeps --install --cleanbuild
