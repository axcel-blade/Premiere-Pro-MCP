<# Checks the runtime, Premiere Pro, the plugin, the connection and the Claude Desktop config. #>
. "$PSScriptRoot\common.ps1"
$ErrorActionPreference = 'Continue'

Write-Step 'Runtime'
Test-Node | Out-Null; Test-Pnpm | Out-Null
Write-Ok "Windows $([Environment]::OSVersion.Version), PowerShell $($PSVersionTable.PSVersion)"
if (Test-Path (Join-Path $ProjectRoot 'dist\index.js')) { Write-Ok 'Server built' } else { Write-Fail 'Server not built. Run: pnpm build' }

Write-Step 'Premiere Pro'
$exes = @(Get-ChildItem (Join-Path $env:ProgramFiles 'Adobe\Adobe Premiere Pro*\Adobe Premiere Pro.exe') -ErrorAction SilentlyContinue)
if ($exes) { $exes | ForEach-Object { Write-Ok "Installed, version $($_.VersionInfo.ProductVersion) (26.3 or later is needed)" } }
else { Write-Warn2 "Not found in $(Join-Path $env:ProgramFiles 'Adobe')" }
if (Get-Process 'Adobe Premiere Pro' -ErrorAction SilentlyContinue) { Write-Ok 'Running' } else { Write-Warn2 'Not running' }

Write-Step 'Plugin'
$ccx = Join-Path $ProjectRoot 'dist\premiere-pro-mcp_premierepro.ccx'
if (Test-Path $ccx) { Write-Ok "Package: $ccx" } else { Write-Fail 'Not packed. Run: pnpm build' }
$status = Join-Path $env:USERPROFILE '.premiere-pro-mcp\bridge\status.json'
if (Test-Path $status) {
  $age = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - (Get-Content $status -Raw | ConvertFrom-Json).time
  if ($age -lt 15) { Write-Ok 'Connected' }
  else { Write-Fail "No sign of the plugin for $([int]$age) seconds. Close any dialog in Premiere Pro, then open Window > UXP Plugins > Premiere Pro MCP." }
} else { Write-Fail 'The plugin has never run. Install it, then open Window > UXP Plugins > Premiere Pro MCP in Premiere Pro.' }

Write-Step 'Claude Desktop config'
$config = Join-Path $env:APPDATA 'Claude\claude_desktop_config.json'
if (Test-Path $config) {
  $entry = (Get-Content $config -Raw | ConvertFrom-Json).mcpServers.'premiere-pro'
  if ($entry) { Write-Ok "Server added: $($entry.args -join ' ')" } else { Write-Warn2 'No "premiere-pro" server in claude_desktop_config.json' }
} else { Write-Warn2 "$config not found" }
