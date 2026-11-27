$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$campusfixRuntime = Join-Path (Split-Path -Parent $PSScriptRoot) '.runtime\node-v22.16.0-win-x64'
if (Test-Path -LiteralPath (Join-Path $campusfixRuntime 'node.exe')) {
  $env:PATH = $campusfixRuntime + ';' + $env:PATH
}
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
  throw 'Install Node.js 22 or newer, then run this script again.'
}
if (-not (Test-Path -LiteralPath 'node_modules')) {
  npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
npm.cmd run dev
