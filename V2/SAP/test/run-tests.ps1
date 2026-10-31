# Runs product_delta.sql scenario tests on a disposable SQL Server 2022 container (no published ports).
# Native stderr (e.g. login retries while SQL Server starts) must not abort; exit codes are checked instead.
$ErrorActionPreference = 'Continue'
$sapDir = Split-Path -Parent $PSScriptRoot
$name = 'esl-sap-delta-test'
$bytes = New-Object byte[] 18; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:MSSQL_SA_PASSWORD = 'Aa1!' + [Convert]::ToBase64String($bytes).Replace('+', 'x').Replace('/', 'y').TrimEnd('=')
docker rm -f $name 2>$null | Out-Null
try {
    docker run -d --name $name -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD --mount "type=bind,source=$sapDir,target=/sql,readonly" mcr.microsoft.com/mssql/server:2022-latest | Out-Null
    $sqlcmd = '/opt/mssql-tools18/bin/sqlcmd'
    for ($i = 0; $i -lt 60; $i++) {
        docker exec -e MSSQL_SA_PASSWORD $name bash -c "$sqlcmd -C -S localhost -U sa -P `"`$MSSQL_SA_PASSWORD`" -Q 'SELECT 1' -b" 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 2
    }
    foreach ($step in @(@('master', 'test/01_mock_sap.sql'), @('fast-price', 'product.sql'), @('fast-price', 'product_delta.sql'), @('fast-price', 'test/02_tests.sql'), @('fast-price', 'product_delta.sql'))) {
        Write-Host "== $($step[1])"
        docker exec -e MSSQL_SA_PASSWORD $name bash -c "$sqlcmd -C -S localhost -U sa -P `"`$MSSQL_SA_PASSWORD`" -d '$($step[0])' -b -I -f 65001 -i '/sql/$($step[1])'"
        if ($LASTEXITCODE -ne 0) { throw "Step $($step[1]) failed." }
    }
} finally {
    docker rm -f $name 2>$null | Out-Null
    Remove-Item Env:MSSQL_SA_PASSWORD -ErrorAction SilentlyContinue
}
