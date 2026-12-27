param([switch]$Archive)
$ErrorActionPreference='Stop'
Set-Location D:\Hop
$cert=Get-Item Cert:\CurrentUser\My\07D9EEEC319DD541C79935AB4903A03EA02C93EA
if(!$Archive){
 foreach($p in 'work\Hop.exe','obj\dist\firefox\HopUpdate.exe','obj\dist\firefox\firefox.exe'){
  $s=Set-AuthenticodeSignature -FilePath $p -Certificate $cert -HashAlgorithm SHA256
  if($s.SignerCertificate.Thumbprint -ne $cert.Thumbprint -or $s.Status -notin 'UnknownError','NotTrusted','Valid'){throw "Signing failed $p $($s.Status)"}
  "$p $($s.Status)"
 }
 return
}
$v=(Get-Content native/hop.version -Raw).Trim()
$zip='D:\Hop\Hop-162.0.2-win64.zip'
$hash=[Security.Cryptography.SHA256]::Create()
$prefix=[Text.Encoding]::ASCII.GetBytes("Hop-win64:$v"+[char]10)
$null=$hash.TransformBlock($prefix,0,$prefix.Length,$prefix,0)
$f=[IO.File]::OpenRead($zip)
try{$digest=$hash.ComputeHash($f)}finally{$f.Dispose()}
$key=[Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
try{[IO.File]::WriteAllBytes("$zip.sig",$key.SignHash($digest,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1))}finally{$key.Dispose()}
