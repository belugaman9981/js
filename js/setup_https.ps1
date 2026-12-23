$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
  winget install --id FiloSottile.mkcert -e --accept-package-agreements --accept-source-agreements
  Write-Host "Close and reopen VS Code, then run this script again."
  exit
}
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {$_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*"} | Select-Object -First 1 -ExpandProperty IPAddress)
mkcert -install
mkcert -cert-file cert.pem -key-file key.pem $ip localhost 127.0.0.1
$ca = (mkcert -CAROOT).Trim()
Write-Host "`nPC IP: $ip"
Write-Host "Copy this file to your iPad: $ca\rootCA.pem"
Write-Host "On iPad: install the profile, then Settings > General > About > Certificate Trust Settings > enable full trust for mkcert."
Write-Host "Then run: py server.py"
