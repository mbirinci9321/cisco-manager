$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$backendDir = Join-Path $PSScriptRoot 'backend'
$frontendDir = Join-Path $PSScriptRoot 'frontend'
$venvDir = Join-Path $backendDir '.venv'
$venvPython = Join-Path $venvDir 'Scripts\python.exe'
$requirements = Join-Path $backendDir 'requirements.txt'
$requirementsStamp = Join-Path $venvDir '.requirements.sha256'
$packageLock = Join-Path $frontendDir 'package-lock.json'
$packageStamp = Join-Path $frontendDir 'node_modules\.package-lock.sha256'
$appUrl = 'http://localhost:8000'

function Write-Step([string]$Text) {
    Write-Host "`n==> $Text" -ForegroundColor Cyan
}

function Get-Hash([string]$Path) {
    (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash
}

function Test-Port([int]$Port) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $result = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        return $result.AsyncWaitHandle.WaitOne(300) -and $client.Connected
    }
    finally {
        $client.Dispose()
    }
}

Write-Host 'Cisco Network Manager baslatiliyor...' -ForegroundColor Green

if (Test-Port 8000) {
    try {
        $response = Invoke-RestMethod -Uri "$appUrl/api/devices" -TimeoutSec 2
        if ($null -ne $response.success) {
            Write-Host 'Uygulama zaten calisiyor; tarayici aciliyor.'
            Start-Process $appUrl
            exit 0
        }
    }
    catch {}
    throw '8000 numarali port baska bir uygulama tarafindan kullaniliyor.'
}

if (-not (Test-Path $venvPython)) {
    Write-Step 'Python sanal ortami olusturuluyor (yalnizca ilk acilista)'
    $python = Get-Command python -ErrorAction SilentlyContinue
    $pythonArgs = @()
    if (-not $python) {
        $python = Get-Command py -ErrorAction SilentlyContinue
        $pythonArgs = @('-3')
    }
    if (-not $python) {
        throw 'Python 3 bulunamadi. Python kurulumu yapip "Add Python to PATH" secenegini etkinlestirin.'
    }
    & $python.Source @pythonArgs -m venv $venvDir
    if ($LASTEXITCODE -ne 0) { throw 'Python sanal ortami olusturulamadi.' }
}

$requirementsHash = Get-Hash $requirements
$installedRequirementsHash = if (Test-Path $requirementsStamp) { (Get-Content $requirementsStamp -Raw).Trim() } else { '' }
if ($requirementsHash -ne $installedRequirementsHash) {
    Write-Step 'Python bagimliliklari kuruluyor'
    & $venvPython -m pip install -r $requirements
    if ($LASTEXITCODE -ne 0) { throw 'Python bagimliliklari kurulamadi. Internet baglantisini kontrol edin.' }
    Set-Content -LiteralPath $requirementsStamp -Value $requirementsHash -Encoding ASCII
}

$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) { $npm = Get-Command npm -ErrorAction SilentlyContinue }
if (-not $npm) {
    throw 'Node.js/npm bulunamadi. Node.js LTS surumunu kurup tekrar deneyin.'
}

$packageHash = Get-Hash $packageLock
$installedPackageHash = if (Test-Path $packageStamp) { (Get-Content $packageStamp -Raw).Trim() } else { '' }
if ($packageHash -ne $installedPackageHash) {
    Write-Step 'Frontend bagimliliklari kuruluyor'
    & $npm.Source ci --prefix $frontendDir
    if ($LASTEXITCODE -ne 0) { throw 'Frontend bagimliliklari kurulamadi. Internet baglantisini kontrol edin.' }
    Set-Content -LiteralPath $packageStamp -Value $packageHash -Encoding ASCII
}

Write-Step 'Frontend hazirlaniyor'
& $npm.Source run build --prefix $frontendDir
if ($LASTEXITCODE -ne 0) { throw 'Frontend derlenemedi.' }

Write-Step 'Sunucu baslatiliyor'
Write-Host "Adres: $appUrl"
Write-Host 'Uygulamayi durdurmak icin bu pencereyi kapatin.'

$browserCommand = "for (`$i = 0; `$i -lt 60; `$i++) { try { Invoke-WebRequest -UseBasicParsing -Uri '$appUrl/api/devices' -TimeoutSec 1 | Out-Null; Start-Process '$appUrl'; exit } catch { Start-Sleep -Milliseconds 500 } }"
Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoLogo', '-NoProfile', '-Command', $browserCommand)

& $venvPython -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
exit $LASTEXITCODE
