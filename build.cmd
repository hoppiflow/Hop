@echo off
setlocal
cd /d D:\Hop
set "TEMP=%CD%\work\tmp"
set "TMP=%TEMP%"
set "CARGO_HOME=%CD%\work\cargo"
set "RUSTUP_HOME=%CD%\work\rust"
set "PATH=%CARGO_HOME%\bin;%PATH%"
if "%1"=="launcher" goto launcher
if not exist firefox-162.0.2\mach exit /b 1
call full.cmd build -j6 || exit /b 1
call full.cmd package || exit /b 1
:launcher
call launcher.cmd || exit /b 1
echo Build complete. See obj\dist and work\Hop.exe. Install with deploy.ps1.
