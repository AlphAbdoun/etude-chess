# Starts the Étude server (if needed) and opens it in its own app window.
$ErrorActionPreference = 'Stop'
$app  = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 4817
$url  = "http://127.0.0.1:$port"

function Test-Up {
  try { (Invoke-WebRequest "$url/api/state" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { $false }
}

function Show-Error($msg) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show($msg, 'Étude', 'OK', 'Error') | Out-Null
}

if (-not (Test-Up)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) {
    foreach ($p in @('K:\node.js\node.exe', "$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe")) {
      if (Test-Path $p) { $node = $p; break }
    }
  }
  if (-not $node) { Show-Error 'Node.js was not found. Install it from nodejs.org, then open Étude again.'; exit 1 }
  Start-Process -FilePath $node -ArgumentList "`"$app\server.mjs`"" -WorkingDirectory $app -WindowStyle Hidden
  $up = $false
  for ($i = 0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 250; if (Test-Up) { $up = $true; break } }
  if (-not $up) { Show-Error 'The Étude server did not start. Try running "node server.mjs" in the app folder to see why.'; exit 1 }
}

$browsers = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
)
$browser = $browsers | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($browser) {
  $profileDir = Join-Path $app 'data\window'
  Start-Process -FilePath $browser -ArgumentList @(
    "--app=$url/#/games",
    "--user-data-dir=`"$profileDir`"",
    '--window-size=1500,960',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=Translate'
  )
} else {
  Start-Process "$url/#/games"
}
