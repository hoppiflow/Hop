@echo off
setlocal
cd /d D:\Hop
set "MOZILLABUILD=D:\Hop\mb\"
set "MOZBUILD_STATE_PATH=D:\Hop\work\state"
set "HOME=D:\Hop\work\home"
set "USERPROFILE=%HOME%"
set "CARGO_HOME=D:\Hop\work\cargo"
set "RUSTUP_HOME=D:\Hop\work\rust"
set "TEMP=D:\Hop\work\tmp"
set "TMP=%TEMP%"
set "PIP_CACHE_DIR=D:\Hop\work\pip"
set "MACH_TELEMETRY_NO_SUBMIT=1"
set "MOZCONFIG=D:/Hop/full.mozconfig"
set "EXTERNAL_TO_MOZILLABUILD_SSH_DIR=C:\Windows\System32\OpenSSH"
set "MSYSTEM=MSYS"
set "MSYS2_PATH_TYPE=inherit"
set "CHERE_INVOKING=1"
mb\msys2\usr\bin\bash.exe --login /d/Hop/src/full.sh %*
exit /b %errorlevel%
