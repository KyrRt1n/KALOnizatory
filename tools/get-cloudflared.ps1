# Fetches the official cloudflared build and refuses to keep it if the checksum differs.
$ErrorActionPreference='Stop'
$version='2026.12.2'
$sha='6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'
$bin=Join-Path $PSScriptRoot '..\bin'
$target=Join-Path $bin 'cloudflared.exe'
New-Item -ItemType Directory -Force $bin | Out-Null
$temp="$target.part"
$ProgressPreference='SilentlyContinue'
Write-Host "cloudflared $version, 56 MB..."
Invoke-WebRequest "https://github.com/cloudflare/cloudflared/releases/download/$version/cloudflared-windows-amd64.exe" -OutFile $temp -UseBasicParsing
if((Get-FileHash $temp -Algorithm SHA256).Hash -ne $sha){Remove-Item $temp;throw 'Checksum mismatch, file removed'}
Move-Item -Force $temp $target
Write-Host 'OK'
