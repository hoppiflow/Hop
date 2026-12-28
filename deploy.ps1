$ErrorActionPreference="Stop"
Set-Location D:\Hop
$source='D:\Hop\obj\dist\firefox'
foreach($file in 'xul.dll','firefox.exe','application.ini','omni.ja','browser\omni.ja'){
 if(!(Test-Path -LiteralPath (Join-Path $source $file))){throw "Missing package file $file"}
}
if((Get-Content "$source\application.ini" -Raw) -notmatch '(?m)^Version=162\.0\.2\s*$'){throw "Unexpected version"}
if(Get-Process firefox -ErrorAction SilentlyContinue | Where-Object {$_.Path -like 'D:\Hop\native\*'}){throw "Close Hop first"}
if(Test-Path native){
 $backup='D:\Hop\work\native-'+(Get-Date -Format yyyyMMddHHmmss)
 Move-Item -LiteralPath D:\Hop\native -Destination $backup
}
Copy-Item -LiteralPath $source -Destination D:\Hop\native -Recurse
Set-Content -Path D:\Hop\native\hop.version -Value 'v0.9.7' -Encoding ascii
Copy-Item -LiteralPath D:\Hop\work\Hop.exe -Destination D:\Hop\Hop.exe -Force

# Invalidate the next startup even for a shortcut that uses another profile.
New-Item -ItemType File -Path 'D:\Hop\native\browser\.purgecaches' -Force | Out-Null
# Gecko can reuse its script cache across Hop releases built from the same Gecko tree.
$compat='D:\Hop\profile-native\compatibility.ini'
if((Test-Path -LiteralPath $compat) -and !(Select-String -Quiet -Pattern '^InvalidateCaches=1$' -LiteralPath $compat)){
 [IO.File]::AppendAllText($compat,[Environment]::NewLine+'InvalidateCaches=1'+[Environment]::NewLine,[Text.Encoding]::ASCII)
}
