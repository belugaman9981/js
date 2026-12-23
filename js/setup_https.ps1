$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
  winget install --id FiloSottile.mkcert -e --accept-package-agreements --accept-source-agreements
  Write-Host "Close and reopen VS Code, then run this script again."; exit
}
$idx = (Get-NetRoute -DestinationPrefix "0.0.0.0/0" | Sort-Object RouteMetric | Select-Object -First 1).InterfaceIndex
$ip = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $idx | Select-Object -First 1).IPAddress
mkcert -install
mkcert -cert-file cert.pem -key-file key.pem $ip localhost 127.0.0.1
$ca = (mkcert -CAROOT).Trim()
Write-Host "`nPC IP: $ip"
Write-Host "If you already installed and fully trusted this mkcert root CA on your iPad, you do not need to repeat that step."
Write-Host "Otherwise copy $ca\rootCA.pem to iPad, install the profile, then enable full trust in Settings > General > About > Certificate Trust Settings."
Write-Host "Then run: py server.py"
