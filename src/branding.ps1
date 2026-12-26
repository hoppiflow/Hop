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
