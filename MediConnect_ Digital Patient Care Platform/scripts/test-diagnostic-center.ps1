param(
  [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin',
  [ValidateSet('test/diagnostic-center.integration.mjs', 'test/backend-workflow.integration.mjs')]
  [string]$TestFile = 'test/diagnostic-center.integration.mjs'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$clusterPath = Join-Path $tempRoot ('mediconnect-diagnostic-test-' + [guid]::NewGuid().ToString('N'))
$previousPort = $env:TEST_DB_PORT
$started = $false
Push-Location -LiteralPath $projectRoot
try {
  foreach ($program in @('initdb.exe', 'pg_ctl.exe', 'createdb.exe')) {
    if (!(Test-Path -LiteralPath (Join-Path $PostgresBin $program))) { throw "PostgreSQL tool missing: $program" }
  }
  $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $env:TEST_DB_PORT = [string]$listener.LocalEndpoint.Port
  $listener.Stop()
  New-Item -ItemType Directory -Path $clusterPath | Out-Null
  & (Join-Path $PostgresBin 'initdb.exe') -D $clusterPath -U postgres -A trust --encoding=UTF8 --locale=C | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Test database initialization failed' }
  & (Join-Path $PostgresBin 'pg_ctl.exe') -D $clusterPath -l (Join-Path $clusterPath 'server.log') -o "-h 127.0.0.1 -p $env:TEST_DB_PORT" -w start
  if ($LASTEXITCODE -ne 0) { throw 'Test database startup failed' }
  $started = $true
  & (Join-Path $PostgresBin 'createdb.exe') -h 127.0.0.1 -p $env:TEST_DB_PORT -U postgres mediconnect_diagnostic_test
  if ($LASTEXITCODE -ne 0) { throw 'Test database creation failed' }
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
  node --test $TestFile
  if ($LASTEXITCODE -ne 0) { throw 'Diagnostic integration tests failed' }
} finally {
  if ($started) {
    & (Join-Path $PostgresBin 'pg_ctl.exe') -D $clusterPath -m fast -w stop
    if ($LASTEXITCODE -eq 0) { $started = $false }
  }
  $resolvedCluster = [IO.Path]::GetFullPath($clusterPath)
  if (!$started -and $resolvedCluster.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $resolvedCluster) -match '^mediconnect-diagnostic-test-[a-f0-9]{32}$') {
    if (Test-Path -LiteralPath $resolvedCluster) { Remove-Item -LiteralPath $resolvedCluster -Recurse -Force }
  }
  $env:TEST_DB_PORT = $previousPort
  Pop-Location
}
