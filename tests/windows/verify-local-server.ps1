[CmdletBinding()]
param(
    [ValidateRange(1024, 65535)][int]$Port = 18787,
    [switch]$OpenBrowser
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Run this evidence script on Windows.' }

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$session = Join-Path $root 'work\windows-server\session.json'
$netstat = Join-Path $env:SystemRoot 'System32\netstat.exe'
$portPattern = '^\s*TCP\s+127\.0\.0\.1:' + $Port + '\s+0\.0\.0\.0:0\s+\S.*\s+\d+\s*$'

function Read-Netstat {
    $rows = @(& $netstat -ano -p TCP)
    if ($LASTEXITCODE -ne 0) { throw 'netstat.exe failed.' }
    return $rows
}

function Invoke-Launcher([string]$Name) {
    & (Join-Path $root $Name)
    if ($LASTEXITCODE -ne 0) { throw "$Name failed with exit code $LASTEXITCODE." }
}

if (Test-Path -LiteralPath $session) { throw 'This checkout already has a server session. Stop it before the evidence run.' }
if (@(Read-Netstat | Where-Object { $_ -match $portPattern }).Count -ne 0) {
    throw "Port $Port already has a listener. Select a different free port."
}

$previous = @{}
foreach ($name in @('AETHER_PORT', 'AETHER_NO_BROWSER', 'AETHER_NO_PAUSE')) {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
$env:AETHER_PORT = [string]$Port
$env:AETHER_NO_PAUSE = '1'
$env:AETHER_NO_BROWSER = if ($OpenBrowser) { '0' } else { '1' }
try {
    Write-Output "BEFORE netstat (127.0.0.1:$Port): LISTENERS=0"
    Invoke-Launcher 'start.bat'

    $record = Get-Content -LiteralPath $session -Raw | ConvertFrom-Json
    $serverId = [int]$record.pid
    if ([int]$record.port -ne $Port -or $serverId -le 0) { throw 'Invalid server identity.' }
    $rows = @(Read-Netstat | Where-Object { $_ -match $portPattern })
    if ($rows.Count -ne 1 -or $rows[0] -notmatch ('\s+' + $serverId + '\s*$')) {
        throw 'The listening PID differs from the recorded process.'
    }
    Get-Process -Id $serverId | Out-Null
    Write-Output 'DURING netstat -ano -p TCP:'
    $rows | Write-Output
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/" -UseBasicParsing -TimeoutSec 10
    if ($response.StatusCode -ne 200 -or $response.Content -notmatch 'Aether Bastion') {
        throw 'The static game was not served.'
    }
    Write-Output "STATIC HTTP=$($response.StatusCode) PID=$serverId"

    Invoke-Launcher 'stop.bat'
    $after = @(Read-Netstat)
    $listeners = @($after | Where-Object { $_ -match $portPattern })
    $ownedRows = @($after | Where-Object { $_ -match ('^\s*TCP\s+.*\s+' + $serverId + '\s*$') })
    $process = Get-Process -Id $serverId -ErrorAction SilentlyContinue
    # Windows may retain FIN_WAIT_2/TIME_WAIT rows after the owning process exits.
    # Listener and process existence are the shutdown gates; closed TCP rows are evidence only.
    if ($listeners.Count -ne 0 -or $null -ne $process) {
        throw 'Listener or process remains after stop.bat.'
    }
    if (Test-Path -LiteralPath $session) { throw 'The session record remains after stop.bat.' }
    Write-Output "AFTER netstat (127.0.0.1:$Port): LISTENERS=0 PID_TCP_ROWS=$($ownedRows.Count) PROCESS=0"
    $ownedRows | Write-Output
} finally {
    if (Test-Path -LiteralPath $session) {
        & (Join-Path $root 'stop.bat')
        if ($LASTEXITCODE -ne 0) { Write-Warning 'Automatic cleanup could not authenticate and stop the server.' }
    }
    foreach ($name in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
    }
}
