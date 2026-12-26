param([int]$Rounds=3,[string]$Folder="results\v4\series")
$ErrorActionPreference="Stop"
Set-Location D:\Hop
$env:TEMP='D:\Hop\work'
$env:TMP=$env:TEMP
$env:PYTHONUTF8='1'
New-Item -ItemType Directory -Force $Folder | Out-Null
$variants=@('Firefox','v3','Hop')
for($round=0;$round -le $Rounds;$round++){
 for($i=0;$i -lt 3;$i++){
  $name=$variants[($i+$round)%3]
  $params=@('Hop','--mixed','--reuse','--report')
  if($name -eq 'Firefox'){$params[0]='Firefox'}
  if($name -eq 'Hop'){ $params+='--package' }
  if($name -eq 'v3'){$params+='--v3'}
  $log=Join-Path $Folder "$round-$name.log"
  python -u src\live.py @params *> $log
  if($LASTEXITCODE -ne 0){throw "Failed $log"}
  if(!(Select-String -Path $log -Pattern '^live check 20 ')){throw "Not all pages active in $log"}
  Write-Output "$round $name done"
 }
}

