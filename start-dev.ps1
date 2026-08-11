param(
  [switch]$NoBrowser
)

$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $repoRoot 'backend'
$frontendDir = Join-Path $repoRoot 'frontend-administrator'

function Test-PortOpen {
  param(
    [int]$Port
  )

  try {
    $result = Test-NetConnection -ComputerName localhost -Port $Port -WarningAction SilentlyContinue
    return $result.TcpTestSucceeded
  } catch {
    return $false
  }
}

Write-Host 'Starting ESL services...' -ForegroundColor Cyan

if (-not (Test-PortOpen -Port 5000)) {
  Write-Host 'Launching backend on http://localhost:5000' -ForegroundColor Green
  $env:AUTH_LOCAL_FALLBACK = 'true'
  Start-Process -FilePath 'npm.cmd' -WorkingDirectory $backendDir -ArgumentList 'start' -WindowStyle Hidden | Out-Null
} else {
  Write-Host 'Backend already running on http://localhost:5000' -ForegroundColor Yellow
}

if (-not (Test-PortOpen -Port 4200)) {
  Write-Host 'Launching admin frontend on http://localhost:4200' -ForegroundColor Green
  Start-Process -FilePath 'npm.cmd' -WorkingDirectory $frontendDir -ArgumentList 'start','--','--host','0.0.0.0','--port','4200' -WindowStyle Hidden | Out-Null
} else {
  Write-Host 'Admin frontend already running on http://localhost:4200' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Open the portal at:' -ForegroundColor Cyan
Write-Host '  http://localhost:4200/login' -ForegroundColor White
Write-Host 'Login with:' -ForegroundColor Cyan
Write-Host '  herlich@gmail.com / password1' -ForegroundColor White
Write-Host ''
Write-Host 'Press Ctrl+C to close this script window. The services will keep running.' -ForegroundColor DarkGray
