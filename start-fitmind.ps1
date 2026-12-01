$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
Write-Host 'FitMind: http://127.0.0.1:8503/fitmind-demo.html'
python -m http.server 8503 --bind 127.0.0.1
