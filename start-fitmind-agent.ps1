$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
Write-Host 'FitMind Agent: http://127.0.0.1:8787/fitmind-demo.html'
node fitmind-server/src/agent-http.mjs
