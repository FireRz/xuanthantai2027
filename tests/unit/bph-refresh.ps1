# Offline tests. No Excel, Outlook or scheduled task required.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\..\..\scripts\auto-feed\bph-logic.ps1"
function Assert-True($Value, $Name) {
    if ($Value -ne $true) { throw "Failed: $Name" }
}
function Assert-Rejected([scriptblock]$Action, $Name) {
    try { & $Action | Out-Null } catch { return }
    throw "Expected rejection: $Name"
}
$now = [datetime]'2026-12-23 06:45'
Assert-True ((Get-BphBudget $now 600 $true) -eq 600) 'start'
Assert-True ((Get-BphBudget $now.AddMinutes(12) 600 $true) -eq 420) 'short retry'
Assert-True ((Get-BphBudget $now.AddMinutes(20) 600 $true) -eq 0) 'SAP deadline'
Assert-True ((Get-BphBudget $now.AddMinutes(-1) 600 $true) -eq 0) 'early'
Assert-True ((Get-BphBudget $now.AddHours(2) 600 $false) -eq 600) 'manual'
$r = @{stage='done'; success=$true; errors=0; completed=$now; before=100; after=50}
Assert-True (!(Test-BphResult $r $now $now 50)) 'exactly half'
$r.after = 49
Assert-True (Test-BphResult $r $now $now 49) 'warning only'
Assert-Rejected { Test-BphResult $r $now $now 48 } 'saved mismatch'
Assert-Rejected { Test-BphResult $r $now $now.AddDays(-1) 49 } 'stale workbook'
$r.after = 0
Assert-Rejected { Test-BphResult $r $now $now 0 } 'empty'
$r.after = 100
$r.errors = 1
Assert-Rejected { Test-BphResult $r $now $now 100 } 'connection errors'
$r.errors = 0
$r.success = $false
Assert-Rejected { Test-BphResult $r $now $now 100 } 'no AfterRefresh'
Assert-True (Test-BphExpired 'FACT_BPH UPDATE-20261209-0644.xlsx' $now) 'expired'
Assert-True (!(Test-BphExpired 'FACT_BPH UPDATE-20261209-0645.xlsx' $now)) '14 days'
Assert-True (!(Test-BphExpired 'other-20251209-0644.xlsx' $now)) 'unrelated'
$dir = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))).FullName
try {
    $path = Join-Path $dir 'source.xlsx'
    $copy = Join-Path $dir 'copy.xlsx'
    [IO.File]::WriteAllText($path,'old')
    [IO.File]::WriteAllText($copy,'new')
    $stamp = [IO.File]::GetLastWriteTimeUtc($path)
    $hash = (Get-FileHash -LiteralPath $path).Hash
    Assert-Rejected { Publish-Bph $path $copy $dir 'wrong hash' $stamp } 'concurrent edit'
    Assert-Rejected { Publish-Bph $path $copy "$dir/missing" $hash $stamp } 'backup failure'
    Assert-True ([IO.File]::ReadAllText($path) -eq 'old') 'original kept'
    Publish-Bph $path $copy $dir $hash $stamp
    Assert-True ([IO.File]::ReadAllText($path) -eq 'new') 'swap'
    $backup = Get-ChildItem -LiteralPath $dir -Filter 'FACT_BPH UPDATE-*.xlsx'
    Assert-True ([IO.File]::ReadAllText($backup.FullName) -eq 'old') 'backup'
} finally {
    Remove-Item -LiteralPath $dir -Recurse -Force
}
Write-Output 'BPH checks passed'
