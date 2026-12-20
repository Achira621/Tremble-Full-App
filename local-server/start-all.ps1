<#
.SYNOPSIS
    Start the entire Tremble app locally AND expose the backend securely on the web via Cloudflare Tunnel.
.EXAMPLE
    .\local-server\start-all.ps1
#>
$ErrorActionPreference = 'Stop'

$LocalServerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppDir = Split-Path -Parent $LocalServerDir
$BackendDir = Join-Path $AppDir 'backend'
$CloudflaredExe = Join-Path $LocalServerDir 'bin\cloudflared.exe'
$TunnelLog = Join-Path $LocalServerDir 'data\logs\tunnel.log'
$VercelUrl = 'https://tremble-full-app-85d9.vercel.app'

Write-Host "=== Tremble Local + Web Start Protocol ===" -ForegroundColor Cyan

# 1. Ensure local SQLite DB & data folders exist
Write-Host "[1/5] Initializing local SQLite database & media engine..." -ForegroundColor Yellow
node (Join-Path $LocalServerDir 'init-db.js')

# 2. Start Public HTTPS Tunnel (Cloudflare if installed in bin/, otherwise zero-download Windows SSH via localhost.run)
$PublicTunnelUrl = ''
if (Test-Path $TunnelLog) { Remove-Item $TunnelLog -Force }
if (Test-Path $CloudflaredExe) {
    Write-Host "[2/5] Starting Cloudflare HTTPS tunnel for port 3000..." -ForegroundColor Yellow
    Start-Process -FilePath $CloudflaredExe `
        -ArgumentList 'tunnel', '--url', 'http://localhost:3000', '--logfile', $TunnelLog `
        -WindowStyle Minimized | Out-Null

    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Path $TunnelLog) {
            $match = Select-String -Path $TunnelLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($match) {
                $PublicTunnelUrl = $match.Matches[0].Value
                break
            }
        }
    }
} else {
    Write-Host "[2/5] Starting zero-download HTTPS tunnel via built-in SSH (localhost.run)..." -ForegroundColor Yellow
    $sshCmd = "ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -R 80:localhost:3000 nokey@localhost.run 2>&1 | Tee-Object -FilePath '$TunnelLog'"
    Start-Process powershell -ArgumentList '-WindowStyle', 'Minimized', '-Command', $sshCmd | Out-Null

    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Path $TunnelLog) {
            $match = Select-String -Path $TunnelLog -Pattern 'https://[a-z0-9-]+\.(app\.)?lhr\.life' -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($match) {
                $PublicTunnelUrl = $match.Matches[0].Value
                break
            }
        }
    }
}

# 3. Start Backend API (port 3000) with USE_LOCAL_DB=true
Write-Host "[3/5] Starting Backend API on http://localhost:3000 ..." -ForegroundColor Yellow
$localPublicEnv = if ($PublicTunnelUrl) { "`$env:LOCAL_PUBLIC_URL='$PublicTunnelUrl'; " } else { '' }
$backendCmd = "Set-Location '$BackendDir'; `$env:USE_LOCAL_DB='true'; `$env:NODE_ENV='development'; `$env:PORT='3000'; ${localPublicEnv}npm run dev"
Start-Process powershell -ArgumentList '-NoExit', '-Command', $backendCmd | Out-Null

# 4. Start Frontend Vite dev server (port 5173) pointing to local backend
Write-Host "[4/5] Starting Frontend UI on http://localhost:5173 ..." -ForegroundColor Yellow
$frontendCmd = "Set-Location '$AppDir'; `$env:VITE_API_URL='http://localhost:3000'; npm run dev"
Start-Process powershell -ArgumentList '-NoExit', '-Command', $frontendCmd | Out-Null

# 5. Wait briefly and verify endpoints
Write-Host "[5/5] Waiting for services to come online..." -ForegroundColor Yellow
$backendReady = $false
for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 2
    try {
        $h = Invoke-RestMethod -Uri 'http://localhost:3000/api/health' -TimeoutSec 2
        if ($h.success) { $backendReady = $true; break }
    } catch { }
}

if ($backendReady) {
    $db = Invoke-RestMethod -Uri 'http://localhost:3000/api/db-status' -TimeoutSec 3
    Write-Host ("Backend     : UP   (http://localhost:3000)  DB: {0} ({1})" -f $db.dbState, $db.host) -ForegroundColor Green
} else {
    Write-Host "Backend     : Starting or failed to respond yet. Check the backend PowerShell window." -ForegroundColor Red
}

Write-Host "Local App   : http://localhost:5173" -ForegroundColor Green
if ($PublicTunnelUrl) {
    Write-Host "Tunnel URL  : $PublicTunnelUrl" -ForegroundColor Cyan
    Write-Host "Web App URL : $VercelUrl/?api=$PublicTunnelUrl" -ForegroundColor Green
}
Write-Host "Data Dir    : $(Join-Path $LocalServerDir 'data')" -ForegroundColor Cyan
Write-Host "Check size  : .\local-server\manage.ps1 size" -ForegroundColor DarkGray
