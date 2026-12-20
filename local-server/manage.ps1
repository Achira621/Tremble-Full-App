<#
.SYNOPSIS
    Manage the local Tremble server & database folder.
.EXAMPLE
    .\manage.ps1 size
    .\manage.ps1 init
    .\manage.ps1 status
    .\manage.ps1 reset-data
#>
param(
    [Parameter(Position = 0)]
    [ValidateSet('status', 'size', 'media-stats', 'init', 'start', 'reset-data')]
    [string]$Action = 'status'
)

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppDir = Split-Path -Parent $RootDir
$BackendDir = Join-Path $AppDir 'backend'
$DataDir = Join-Path $RootDir 'data'
$DbPath = Join-Path $DataDir 'db\tremble.sqlite'
$UploadsDir = Join-Path $DataDir 'uploads'
$LogsDir = Join-Path $DataDir 'logs'

function Get-FolderSizeMB([string]$Path) {
    if (-not (Test-Path $Path)) { return 0 }
    $bytes = (Get-ChildItem -Path $Path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
    if (-not $bytes) { return 0 }
    return [math]::Round($bytes / 1MB, 3)
}

switch ($Action) {
    'init' {
        node (Join-Path $RootDir 'init-db.js')
    }
    'size' {
        Write-Host "=== Tremble Local Data Disk Usage ===" -ForegroundColor Cyan
        Write-Host ("Data folder : {0}" -f $DataDir)
        Write-Host ("  Database  : {0} MB  ({1})" -f (Get-FolderSizeMB (Join-Path $DataDir 'db')), $DbPath)
        Write-Host ("  Uploads   : {0} MB  ({1})" -f (Get-FolderSizeMB $UploadsDir), $UploadsDir)
        Write-Host ("  MediaBlobs: {0} MB  ({1})" -f (Get-FolderSizeMB (Join-Path $DataDir 'media')), (Join-Path $DataDir 'media'))
        Write-Host ("  Logs      : {0} MB  ({1})" -f (Get-FolderSizeMB $LogsDir), $LogsDir)
        Write-Host ("TOTAL       : {0} MB" -f (Get-FolderSizeMB $DataDir)) -ForegroundColor Green
    }
    'media-stats' {
        node -e "const { getMediaStats } = require('$($RootDir.Replace('\','/'))/mediaEngine.js'); console.log(JSON.stringify(getMediaStats(), null, 2));"
    }
    'status' {
        Write-Host "=== Local Database ===" -ForegroundColor Cyan
        if (Test-Path $DbPath) {
            $item = Get-Item $DbPath
            Write-Host ("SQLite DB   : EXISTS ({0} KB, modified {1})" -f ([math]::Round($item.Length / 1KB, 1)), $item.LastWriteTime)
        } else {
            Write-Host "SQLite DB   : NOT INITIALIZED (run: .\manage.ps1 init)" -ForegroundColor Yellow
        }
        Write-Host ("Data Total  : {0} MB" -f (Get-FolderSizeMB $DataDir))

        Write-Host "`n=== Local API Server (localhost:3000) ===" -ForegroundColor Cyan
        try {
            $health = Invoke-RestMethod -Uri 'http://localhost:3000/api/health' -TimeoutSec 3
            $db = Invoke-RestMethod -Uri 'http://localhost:3000/api/db-status' -TimeoutSec 3
            Write-Host ("API Health  : UP ({0})" -f $health.message) -ForegroundColor Green
            Write-Host ("DB Status   : {0} ({1})" -f $db.dbState, $db.host) -ForegroundColor Green
        } catch {
            Write-Host "API Server  : NOT RUNNING (run: .\manage.ps1 start)" -ForegroundColor Yellow
        }
    }
    'start' {
        node (Join-Path $RootDir 'init-db.js')
        $env:USE_LOCAL_DB = 'true'
        $env:NODE_ENV = 'development'
        $env:PORT = '3000'
        Write-Host "Starting local backend server on http://localhost:3000 with LOCAL SQLite DB..." -ForegroundColor Green
        Set-Location $BackendDir
        npm run dev
    }
    'reset-data' {
        if (Test-Path $DataDir) {
            $sizeMB = Get-FolderSizeMB $DataDir
            $confirm = Read-Host "Delete ALL local data ($sizeMB MB) in '$DataDir'? Type YES to confirm"
            if ($confirm -eq 'YES') {
                Remove-Item -Path $DataDir -Recurse -Force
                Write-Host "Deleted $DataDir ($sizeMB MB freed)." -ForegroundColor Green
            } else {
                Write-Host "Cancelled. Nothing deleted."
            }
        } else {
            Write-Host "Nothing to delete. '$DataDir' does not exist."
        }
    }
}
