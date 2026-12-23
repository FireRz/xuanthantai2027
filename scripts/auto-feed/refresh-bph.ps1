# No writes to source and no notifications unless -Publish is explicitly requested.
[CmdletBinding(DefaultParameterSetName='Preview')]
param(
    [Parameter(ParameterSetName='Preview')][switch]$DryRun,
    [Parameter(ParameterSetName='Preview')][string]$SourcePath = 'E:\BI INCENTIVE\FACT\FACT_BPH\FACT_BPH UPDATE.xlsx',
    [Parameter(ParameterSetName='Live',Mandatory)][switch]$Publish,
    [Parameter(ParameterSetName='Live')][switch]$Scheduled,
    [ValidateRange(1,600)][int]$TimeoutSeconds = 600
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\bph-logic.ps1"
$homeDir = 'D:\AutoFeed\bph'
$started = Get-Date
$run = [guid]::NewGuid().ToString()
$work = Join-Path $homeDir "work\$run"
$copy = Join-Path $work 'refresh.xlsx'
$backupDir = Join-Path $homeDir 'backup'
$log = Join-Path $homeDir ($started.ToString('yyyy-MM-dd') + '.jsonl')
$utf8 = [Text.UTF8Encoding]::new($false)
$auth = 'Không làm mới được dữ liệu. Kiểm tra mạng, nếu phiên hết hạn cần đăng nhập lại SharePoint trong Excel.'

function Write-Event($Event, $Message) {
    $data = [ordered]@{
        at = (Get-Date).ToString('o'); run = $run; dryRun = !$Publish; event = $Event
        before = $result.before; after = $result.after; refreshedAt = $result.completed
        seconds = [Math]::Round(((Get-Date) - $started).TotalSeconds, 2); message = $Message
    }
    $json = $data | ConvertTo-Json -Compress
    [IO.File]::AppendAllText($log, $json + [Environment]::NewLine, $utf8)
    Write-Output $json
}

function Send-Warning($Message) {
    if (!$Publish) { return }
    try {
        $to = (Get-Content 'D:\AutoFeed\upload.json' -Raw -Encoding UTF8 | ConvertFrom-Json).notifyEmail
        if (!$to -or ([Net.Mail.MailAddress]$to).Address -ne $to) { throw 'Missing email' }
        $payload = @{ to = $to; subject = '[AutoFeed] Cảnh báo làm mới BPH'; body = "$Message ($run)" }
        $info = New-Object Diagnostics.ProcessStartInfo
        $info.FileName = "$PSHOME\powershell.exe"
        $info.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ""$PSScriptRoot\notify.ps1"""
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardInput = $true
        $mail = [Diagnostics.Process]::Start($info)
        $mail.StandardInput.Write([Convert]::ToBase64String($utf8.GetBytes(($payload | ConvertTo-Json))))
        $mail.StandardInput.Close()
        if (!$mail.WaitForExit(30000)) { $mail.Kill(); throw 'Timeout' }
        if ($mail.ExitCode) { throw 'Outlook' }
        Write-Event 'notify-sent' ''
    } catch { Write-Event 'notify-failed' 'Kiểm tra notifyEmail và Outlook.' }
}

function Read-Part($Zip, $Name) {
    $reader = [IO.StreamReader]::new($Zip.GetEntry($Name).Open())
    try { return [xml]$reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Stop-OwnedExcel {
    $pidFile = Join-Path $work 'excel.pid'
    if ([IO.File]::Exists($pidFile)) {
        $id, $ticks = [IO.File]::ReadAllText($pidFile).Split(' ')
        $excel = Get-Process -Id ([int]$id) -ErrorAction SilentlyContinue
        if ($excel -and $excel.ProcessName -eq 'EXCEL' -and $excel.StartTime.Ticks -eq [long]$ticks) {
            if (!$excel.WaitForExit(2000)) { $excel.Kill(); [void]$excel.WaitForExit(3000) }
        }
    }
}

[void][IO.Directory]::CreateDirectory($work)
Write-Event 'start' ''
$failure = 'Không đọc được file BPH hoặc file đang mở. Bỏ qua lượt này.'
$keep = $false
try {
    $budget = Get-BphBudget $started $TimeoutSeconds $Scheduled.IsPresent
    if (!$budget) { Write-Event 'skipped' 'Ngoài giờ làm mới trước SAP.'; exit 0 }
    $source = Open-BphSource $SourcePath
    try {
        $stamp = [IO.File]::GetLastWriteTimeUtc($SourcePath)
        [IO.File]::Copy($SourcePath, $copy)
        $hash = (Get-FileHash -LiteralPath $copy).Hash
    } finally { $source.Dispose() }

    $failure = 'Không mở được phiên Excel riêng hoặc bảng Query1.'
    $params = "-NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -File ""$PSScriptRoot\bph-excel.ps1"" -WorkDir ""$work"""
    $worker = Start-Process "$PSHOME\powershell.exe" -ArgumentList $params -WindowStyle Hidden -PassThru
    try {
        $finished = $worker.WaitForExit($budget * 1000)
        if (!$finished) { $worker.Kill(); [void]$worker.WaitForExit(3000) }
    } finally { Stop-OwnedExcel }
    $failure = if ($finished) { $auth } else { "Quá $budget giây. $auth" }
    $result = Get-Content "$work\result.json" -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($finished -and $result.stage -eq 'excel') { $failure = 'Không mở được Excel hoặc bảng Query1.' }
    if ($result.stage -eq 'save') { $failure = 'Không lưu được bản sao.' }
    if (!$finished -or $worker.ExitCode) { throw 'Excel' }

    $failure = 'Bảng Query1 rỗng, sai số dòng hoặc chưa cập nhật ngày làm mới.'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($copy)
    try {
        $table = (Read-Part $zip 'xl/tables/table1.xml').table
        if ($table.displayName -ne 'Query1' -or $table.ref -notmatch '^A1:[A-Z]+(\d+)$') { throw 'Layout' }
        $rows = [int]$Matches[1] - 1
        $modified = [datetime]((Read-Part $zip 'docProps/core.xml').coreProperties.modified.InnerText)
        $drop = Test-BphResult $result $started $modified $rows
    } finally { $zip.Dispose() }

    if ($Publish) {
        $failure = 'File gốc đã đổi, đang mở hoặc không thể sao lưu và thay file.'
        if ($Scheduled -and !(Get-BphBudget (Get-Date) $TimeoutSeconds $true)) { throw 'Late' }
        [void][IO.Directory]::CreateDirectory($backupDir)
        Publish-Bph $SourcePath $copy $backupDir $hash $stamp
    } else {
        $keep = $true
        Write-Output $copy
    }
    Write-Event 'success' ''
    if ($drop) {
        $warning = "Số dòng BPH giảm hơn 50% từ $($result.before) xuống $rows."
        Write-Event 'warning' $warning
        Send-Warning $warning
    }
    if ($Publish) {
        try {
            Get-ChildItem -LiteralPath $backupDir -File | Where-Object {
                Test-BphExpired $_.Name (Get-Date)
            } | ForEach-Object { Remove-Item -LiteralPath $_.FullName }
        } catch {
            $warning = 'Không dọn được bản sao lưu quá 14 ngày.'
            Write-Event 'warning' $warning
            Send-Warning $warning
        }
    }
} catch {
    Write-Event 'failed' $failure
    Send-Warning $failure
    exit 1
} finally {
    if (!$keep) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
}
