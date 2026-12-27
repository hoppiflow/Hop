param([string]$Tree="D:\Hop\firefox-162.0.2")
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$brand=Join-Path $Tree 'browser\branding\unofficial'
if(!(Test-Path "$brand\configure.sh")){throw "Unknown target"}
$original=[Drawing.Image]::FromFile((Resolve-Path "$PSScriptRoot\..\assets\bear.png").Path)
function New-HopMark([int]$Size){
  $bitmap=[Drawing.Bitmap]::new($Size,$Size)
  $g=[Drawing.Graphics]::FromImage($bitmap)
  $g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode=[Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($original,0,0,$Size,$Size)
  $stream=[IO.MemoryStream]::new()
  $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
  $bytes=$stream.ToArray()
  $bitmap.Dispose();$stream.Dispose();$g.Dispose()
  return ,$bytes
}
$sizes=16,22,24,32,48,64,128,256
$assets=@{}
foreach($n in $sizes){
 $assets[$n]=New-HopMark $n
 [IO.File]::WriteAllBytes("$brand\default$n.png",$assets[$n])
}
foreach($n in 70,150){[IO.File]::WriteAllBytes("$brand\VisualElements_$n.png",(New-HopMark $n))}
foreach($variant in 'about-logo','about-logo-private'){
 [IO.File]::WriteAllBytes("$brand\content\$variant.png",$assets[128])
 [IO.File]::WriteAllBytes("$brand\content\$variant@2x.png",$assets[256])
}
$ico=[IO.MemoryStream]::new()
$writer=[IO.BinaryWriter]::new($ico)
$writer.Write([uint16]0);$writer.Write([uint16]1);$writer.Write([uint16]$sizes.Count)
$offset=6+16*$sizes.Count
foreach($n in $sizes){
 $writer.Write([byte]($n%256));$writer.Write([byte]($n%256));$writer.Write([uint16]0)
 $writer.Write([uint16]1);$writer.Write([uint16]32)
 $writer.Write([uint32]$assets[$n].Length);$writer.Write([uint32]$offset)
 $offset+=$assets[$n].Length
}
foreach($n in $sizes){$writer.Write([byte[]]$assets[$n])}
foreach($name in 'firefox','firefox64'){[IO.File]::WriteAllBytes("$brand\$name.ico",$ico.ToArray())}
$writer.Dispose();$ico.Dispose()
$original.Dispose()
$data=[Convert]::ToBase64String($assets[256])
'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><image width="256" height="256" href="data:image/png;base64,'+$data+'"/></svg>' | Set-Content "$brand\content\about-logo.svg" -Encoding ascii
foreach($name in 'about-wordmark','firefox-wordmark'){
 '<svg xmlns="http://www.w3.org/2000/svg" width="152" height="68" viewBox="0 0 152 68"><style>text{fill:#242528}@media(prefers-color-scheme:dark){text{fill:#e2e3e3}}</style><text x="3" y="51" font-family="Segoe UI,sans-serif" font-weight="700" font-size="62">Hop</text></svg>' | Set-Content "$brand\content\$name.svg" -Encoding ascii
}

# Export each cell independently so Gecko decodes only the visible pose.
$sheet=[Drawing.Bitmap]::new((Resolve-Path "$PSScriptRoot\..\assets\poses.png").Path)
$xs=0,419,805,1254
$ys=0,424,835,1254
$names='search','private','settings','download','bookmarks','history','sleep','offline','wave'
for($i=0;$i -lt 9;$i++){
  $c=$i%3; $r=[math]::Floor($i/3)
  $rect=[Drawing.Rectangle]::new($xs[$c],$ys[$r],($xs[$c+1]-$xs[$c]),($ys[$r+1]-$ys[$r]))
  $original=$sheet.Clone($rect,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $png=New-HopMark 256
  [IO.File]::WriteAllBytes("$brand\content\hop-$($names[$i]).png",$png)
  if($i -in 1,8){
    $variant=if($i -eq 1){'about-logo-private'}else{'about-logo'}
    [IO.File]::WriteAllBytes("$brand\content\$variant.png",(New-HopMark 128))
    [IO.File]::WriteAllBytes("$brand\content\$variant@2x.png",$png)
  }
  $original.Dispose()
}
$sheet.Dispose()
Copy-Item "$PSScriptRoot\pages.css" "$brand\content\hop-pages.css" -Force
Copy-Item "$PSScriptRoot\icons\hop-*.svg" "$brand\content" -Force
$sheet=[Drawing.Bitmap]::new((Resolve-Path "$PSScriptRoot\..\assets\actions.png").Path)
$dir=Join-Path $PSScriptRoot '..\work\poses'
New-Item $dir -ItemType Directory -Force | Out-Null
$names='heart','party','lock','laptop','paint','sync','plant','sad','check'
for($i=0;$i -lt 9;$i++){
  $x=[int]($sheet.Width/3)
  $y=[int]($sheet.Height/3)
  $rect=[Drawing.Rectangle]::new((($i%3)*$x),([math]::Floor($i/3)*$y),$x,$y)
  $original=$sheet.Clone($rect,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  [IO.File]::WriteAllBytes("$dir\$($names[$i]).png",(New-HopMark 192))
  $original.Dispose()
}
$sheet.Dispose()
python "$PSScriptRoot\mascots.py" "$Tree"
if($LASTEXITCODE){throw "Mascot export failed"}
Copy-Item "$PSScriptRoot\..\assets\assistant.png" "$brand\content\hop-assistant.png" -Force
Copy-Item "$PSScriptRoot\hop-groq-*.sys.mjs" "$brand\content" -Force
Copy-Item "$PSScriptRoot\assistant.js" "$brand\content\hop-assistant.js" -Force
