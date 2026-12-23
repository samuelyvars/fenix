# Builds the release app and installs it for the current user on Windows.
# Usage: npm run app:install:windows
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$version = (Get-Content apps/desktop/src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
$bundle = "apps/desktop/src-tauri/target/release/bundle/nsis"

npm run build
if ($LASTEXITCODE -ne 0) { exit 1 }
$setup = Get-Item "$bundle/Fenix_${version}_*-setup.exe" | Sort-Object LastWriteTime | Select-Object -Last 1
if (-not $setup) { throw "Installer not found in $bundle" }

# Windows cannot replace a running program: quit the app, and the MCP server Claude Desktop keeps open.
$folder = Join-Path $env:LOCALAPPDATA "Fenix"
$running = @(Get-Process fenix, fenix-mcp -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$folder\*" })
if ($running) {
  $running | Stop-Process -Force
  $running | Wait-Process -Timeout 10 -ErrorAction SilentlyContinue
}

$install = Start-Process $setup.FullName -ArgumentList "/S" -Wait -PassThru
if ($install.ExitCode -ne 0) { throw "The installer failed (code $($install.ExitCode))" }
Start-Process (Join-Path $folder "fenix.exe")
Write-Host "Installed in $folder"
