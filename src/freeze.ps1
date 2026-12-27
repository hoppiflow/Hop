$ErrorActionPreference="Stop"
Set-Location D:\Hop
$env:PYINSTALLER_CONFIG_DIR='D:\Hop\work\pycache'
$env:TEMP='D:\Hop\work\tmp'
$env:TMP=$env:TEMP
.\work\update-runtime\Scripts\python.exe -m PyInstaller --clean --noconfirm --onefile --name HopUpdate --specpath work --distpath work --workpath work\pybuild --add-data "D:\Hop\src\hop-signing.cer:." src\update.py
if($LASTEXITCODE){throw 'PyInstaller failed'}
