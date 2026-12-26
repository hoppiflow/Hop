$ErrorActionPreference='Stop'
Set-Location D:\Hop
$tree='firefox-162.0.2'
$file="$tree.source.tar.xz"
if(Test-Path $tree){throw "Existing source tree, refusing to overwrite"}
New-Item work/tmp,work/home,work/state -ItemType Directory -Force | Out-Null
if(!(Test-Path $file)){
 curl.exe -fL "https://archive.mozilla.org/pub/firefox/releases/162.0.2/source/$file" -o $file
 if($LASTEXITCODE){throw "Download failed"}
}
if((Get-FileHash $file -Algorithm SHA512).Hash -ne ((Get-Content SHA512SUMS -First 1) -split ' ')[0]){throw "SHA512 mismatch"}
tar.exe -xf $file
if($LASTEXITCODE){throw "Extraction failed"}
git apply --directory=$tree Hop.patch
if($LASTEXITCODE){throw "Patch failed"}
.\src\branding.ps1
