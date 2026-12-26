@echo off
setlocal
cd /d D:\Hop
set "TEMP=%CD%\work\tmp"
set "TMP=%TEMP%"
set "RUSTUP_HOME=%CD%\work\rust"
set "CARGO_HOME=%CD%\work\cargo"
set "PATH=%CD%\work\cargo\bin;%PATH%"
call "D:\visual\VC\Auxiliary\Build\vcvars64.bat" || exit /b 1
rc.exe /nologo /fo work\Hop.res src\Hop.rc || exit /b 1
rustc --edition 2021 -O -C strip=symbols -C link-arg=work\Hop.res src\main.rs -o work\Hop.exe || exit /b 1
