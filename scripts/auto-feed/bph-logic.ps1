function Get-BphBudget([datetime]$Now, [int]$Timeout, [bool]$Scheduled) {
    if (!$Scheduled) { return $Timeout }
    # Keep one minute for publishing, cleanup and Outlook. Never start a late retry.
    if ($Now.TimeOfDay -lt [timespan]'06:45') { return 0 }
    return [Math]::Max(0, [Math]::Min($Timeout, [int][Math]::Floor(
        ($Now.Date.AddHours(7).AddMinutes(4) - $Now).TotalSeconds)))
}

function Test-BphResult($Result, [datetime]$Started, [datetime]$Modified, [int]$SavedRows) {
    if ($Result.stage -ne 'done' -or $Result.success -ne $true -or $Result.errors -ne 0 -or
        !$Result.completed -or ([datetime]$Result.completed) -lt $Started -or
        $Modified -lt $Started.AddSeconds(-1) -or $SavedRows -le 0 -or $SavedRows -ne $Result.after) {
        throw 'Invalid refresh'
    }
    return ($SavedRows * 2 -lt $Result.before)
}

function Test-BphExpired([string]$Name, [datetime]$Now) {
    if ($Name -cnotmatch '^FACT_BPH UPDATE-(\d{8}-\d{4})(?:-\d+)?\.xlsx$') { return $false }
    $date = [datetime]::MinValue
    return [datetime]::TryParseExact($Matches[1], 'yyyyMMdd-HHmm', $null, 'None', [ref]$date) -and
        $date -lt $Now.AddDays(-14)
}

function Open-BphSource($Path) {
    $owner = Join-Path (Split-Path $Path) ('~$' + [IO.Path]::GetFileName($Path))
    if (Test-Path -LiteralPath $owner) { throw 'Open in Excel' }
    # Also detect existing readers without an Excel owner file.
    [IO.File]::Open($Path, 'Open', 'Read', 'None').Dispose()
    # Deny writers until we finish copying or atomically swapping the file.
    return [IO.File]::Open($Path, 'Open', 'Read', 'Read,Delete')
}

function Publish-Bph($Path, $Copy, $BackupDir, $ExpectedHash, $ExpectedTime) {
    $temp = Join-Path (Split-Path $Path) ('.bph-' + [guid]::NewGuid() + '.tmp')
    $source = Open-BphSource $Path
    try {
        if ([IO.File]::GetLastWriteTimeUtc($Path) -ne $ExpectedTime -or
            (Get-FileHash -InputStream $source).Hash -ne $ExpectedHash) { throw 'Source changed' }
        $stamp = Get-Date -Format 'yyyyMMdd-HHmm'
        $backup = Join-Path $BackupDir "FACT_BPH UPDATE-$stamp.xlsx"
        if (Test-Path -LiteralPath $backup) {
            $backup = Join-Path $BackupDir "FACT_BPH UPDATE-$stamp-$((Get-Date).Ticks).xlsx"
        }
        [IO.File]::Copy($Path, $backup)
        if ((Get-FileHash -LiteralPath $backup).Hash -ne $ExpectedHash) { throw 'Backup failed' }
        [IO.File]::Copy($Copy, $temp)
        [IO.File]::Replace($temp, $Path, [NullString]::Value)
    } finally {
        $source.Dispose()
        if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
    }
}
