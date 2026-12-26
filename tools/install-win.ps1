# Install the unified zotero-agent-zotero.xpi into the Windows Zotero profile,
# clear Zotero 10/11 cached extension scan prefs so the new build is guaranteed
# to load on next launch, and print SHA-256 verification.
param(
  [string]$ProfilePath = "",
  [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$XpiSrc = Join-Path $Root "build\zotero-agent-zotero.xpi"

if (-not (Test-Path -LiteralPath $XpiSrc)) {
  throw "ERROR: $XpiSrc not found - run tools/build.sh first"
}

if (-not $ProfilePath) {
  $profilesRoot = Join-Path $env:APPDATA "Zotero\Zotero\Profiles"
  $found = Get-ChildItem -LiteralPath $profilesRoot -Directory -ErrorAction Stop |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName "prefs.js") } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $found) {
    throw "ERROR: Could not find a Zotero profile under $profilesRoot"
  }
  $ProfilePath = $found.FullName
}

$ExtDir = Join-Path $ProfilePath "extensions"
New-Item -ItemType Directory -Path $ExtDir -Force | Out-Null
$XpiDst = Join-Path $ExtDir "zotero-agent-mcp@yjy.dev.xpi"
$LegacyDst = Join-Path $ExtDir "agent-zotero@yjy.dev.xpi"
$PrefsPath = Join-Path $ProfilePath "prefs.js"

# Cleanly close Zotero if running so prefs.js and extensions/ are unlocked.
# Capture its executable path first so custom install locations (e.g. E:\Zotero\zotero.exe) relaunch cleanly.
$detectedZoteroExe = ""
$zProcs = Get-Process -Name "zotero" -ErrorAction SilentlyContinue
if ($zProcs) {
  $detectedZoteroExe = ($zProcs | Where-Object { $_.Path } | Select-Object -First 1 -ExpandProperty Path)
  Write-Host "Zotero is running - requesting graceful close..."
  foreach ($p in $zProcs) {
    if ($p.MainWindowHandle -ne 0) {
      [void]$p.CloseMainWindow()
    }
  }
  for ($i = 0; $i -lt 30; $i++) {
    if (-not (Get-Process -Name "zotero" -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 500
  }
  if (Get-Process -Name "zotero" -ErrorAction SilentlyContinue) {
    throw "ERROR: Zotero did not exit cleanly within 15s"
  }
  # Give Windows/Gecko a brief beat to release profile locks before copying/relaunching.
  Start-Sleep -Milliseconds 500
}

Copy-Item -LiteralPath $XpiSrc -Destination $XpiDst -Force
if (Test-Path -LiteralPath $LegacyDst) {
  Remove-Item -LiteralPath $LegacyDst -Force
  Write-Host "Removed legacy standalone $LegacyDst"
}

# Zotero 10/11 default to extensions.startupScanScopes=0; strip cached app
# build/version lines so Zotero rescans extensions/ on next startup.
if (Test-Path -LiteralPath $PrefsPath) {
  $lines = Get-Content -LiteralPath $PrefsPath -Encoding UTF8
  $filtered = $lines | Where-Object {
    $_ -notmatch 'extensions\.lastAppBuildId' -and $_ -notmatch 'extensions\.lastAppVersion'
  }
  if ($filtered.Count -ne $lines.Count) {
    [System.IO.File]::WriteAllLines($PrefsPath, [string[]]$filtered, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "Cleared cached extensions.lastAppBuildId / extensions.lastAppVersion in prefs.js"
  }
}

$srcHash = (Get-FileHash -LiteralPath $XpiSrc -Algorithm SHA256).Hash
$dstHash = (Get-FileHash -LiteralPath $XpiDst -Algorithm SHA256).Hash
$dstSize = (Get-Item -LiteralPath $XpiDst).Length
Write-Host "Installed: $XpiDst ($dstSize bytes)"
Write-Host "SHA256 src: $srcHash"
Write-Host "SHA256 dst: $dstHash"
if ($srcHash -ne $dstHash) {
  throw "ERROR: Installed XPI SHA-256 mismatch!"
}

if (-not $NoLaunch) {
  $candidates = @()
  if ($detectedZoteroExe) { $candidates += $detectedZoteroExe }
  foreach ($regKey in @(
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\zotero.exe",
    "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\zotero.exe"
  )) {
    try {
      $val = (Get-ItemProperty -Path $regKey -ErrorAction SilentlyContinue).'(default)'
      if ($val) { $candidates += $val.Trim('"') }
    } catch {}
  }
  $candidates += @(
    "C:\Program Files\Zotero\zotero.exe",
    "C:\Program Files (x86)\Zotero\zotero.exe",
    (Join-Path $env:LOCALAPPDATA "Programs\Zotero\zotero.exe")
  )
  $zExe = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
  if ($zExe) {
    $launched = $false
    if (Get-Command cua-driver -ErrorAction SilentlyContinue) {
      $launchJson = '{"path":"' + ($zExe -replace '\\','\\\\') + '"}'
      $null = $launchJson | cua-driver launch_app 2>&1
      if ($LASTEXITCODE -eq 0) {
        for ($i = 0; $i -lt 10; $i++) {
          if (Get-Process -Name "zotero" -ErrorAction SilentlyContinue) { $launched = $true; break }
          Start-Sleep -Milliseconds 300
        }
      }
    }
    if (-not $launched) {
      Start-Process -FilePath $zExe | Out-Null
      for ($i = 0; $i -lt 10; $i++) {
        if (Get-Process -Name "zotero" -ErrorAction SilentlyContinue) { $launched = $true; break }
        Start-Sleep -Milliseconds 300
      }
    }
    if ($launched) {
      Write-Host "Launched Zotero: $zExe"
    } else {
      Write-Warning "Zotero launch command ran ($zExe) but process did not stay running; please check Zotero."
    }
  } else {
    Write-Warning "Could not locate zotero.exe automatically; please launch Zotero manually."
  }
}
