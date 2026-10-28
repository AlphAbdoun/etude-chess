# One-time setup: fetches Stockfish if missing and puts Étude on the desktop and Start menu.
$ErrorActionPreference = 'Stop'
$app = Split-Path -Parent $MyInvocation.MyCommand.Path
$engineDir = Join-Path $app 'engine'
New-Item -ItemType Directory -Force $engineDir | Out-Null

if (-not (Get-ChildItem $engineDir -Filter 'stockfish*.exe' -ErrorAction SilentlyContinue)) {
  Write-Host 'Downloading Stockfish...'
  $release = Invoke-RestMethod 'https://api.github.com/repos/official-stockfish/Stockfish/releases/latest' -Headers @{ 'User-Agent' = 'Etude' }
  $asset = $release.assets | Where-Object { $_.name -match 'windows-x86-64' } | Select-Object -First 1
  $tmp = Join-Path $env:TEMP 'etude-stockfish'
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force $tmp | Out-Null
  $zip = Join-Path $tmp 'sf.zip'
  curl.exe -L --fail -o $zip $asset.browser_download_url
  Expand-Archive $zip -DestinationPath $tmp -Force
  $exe = Get-ChildItem $tmp -Recurse -Filter 'stockfish*.exe' | Sort-Object Length -Descending | Select-Object -First 1
  Copy-Item $exe.FullName (Join-Path $engineDir 'stockfish.exe')
  Remove-Item $tmp -Recurse -Force
  Write-Host "Installed $($release.tag_name)"
}

$shell = New-Object -ComObject WScript.Shell
$targets = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Étude.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'Étude.lnk')
)
foreach ($path in $targets) {
  $lnk = $shell.CreateShortcut($path)
  $lnk.TargetPath = "$env:SystemRoot\System32\wscript.exe"
  $lnk.Arguments = "`"$app\Etude.vbs`""
  $lnk.WorkingDirectory = $app
  $lnk.IconLocation = "$app\assets\etude.ico,0"
  $lnk.Description = 'Étude: review your chess.com games with Stockfish'
  $lnk.Save()
}
Write-Host 'Étude is on your desktop and in the Start menu.'
