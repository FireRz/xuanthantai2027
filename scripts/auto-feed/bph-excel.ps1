# Only process the staging copy. Parent enforces timeout independently of COM.
param([Parameter(Mandatory)][string]$WorkDir)
$ErrorActionPreference = 'Stop'
$copy = Join-Path $WorkDir 'refresh.xlsx'
$report = @{ stage = 'excel'; before = $null; after = $null }
function Save-Report {
    [IO.File]::WriteAllText((Join-Path $WorkDir 'result.json'), ($report | ConvertTo-Json))
}
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class BphExcel {
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
    public bool? Success;
    public void Watch(object table) {
        // Excel.RefreshEvents.AfterRefresh(bool Success). RefreshAll itself returns void.
        ComEventsHelper.Combine(table, new Guid("0002441b-0000-0000-c000-000000000046"),
            1597, new Action<bool>(ok => Success = ok));
    }
}
"@
$existing = @(Get-Process EXCEL -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
try {
    $app = New-Object -ComObject Excel.Application
    $excelId = 0
    [void][BphExcel]::GetWindowThreadProcessId([IntPtr]$app.Hwnd, [ref]$excelId)
    if (!$excelId -or $excelId -in $existing) { throw 'Not isolated' }
    $process = Get-Process -Id $excelId
    if ($process.ProcessName -ne 'EXCEL' -or $app.Workbooks.Count) { throw 'Not isolated' }
    $owned = $true
    [IO.File]::WriteAllText((Join-Path $WorkDir 'excel.pid'), "$excelId $($process.StartTime.Ticks)")
    $process.PriorityClass = 'BelowNormal'
    $app.Visible = $false
    $app.DisplayAlerts = $false
    $app.AskToUpdateLinks = $false
    $app.AutomationSecurity = 3
    $book = $app.Workbooks.Open($copy, 0, $false)
    $table = $book.Worksheets.Item(1).ListObjects.Item('Query1')
    $query = $table.QueryTable
    $report.before = $table.ListRows.Count
    if ($book.ReadOnly -or !$query.EnableRefresh) { throw 'Invalid workbook' }
    $connections = @()
    for ($i = 1; $i -le $book.Connections.Count; $i++) {
        $ole = $book.Connections.Item($i).OLEDBConnection
        $connections += @{ ole = $ole; background = $ole.BackgroundQuery }
        $ole.BackgroundQuery = $false
    }
    $query.BackgroundQuery = $false
    $watch = New-Object BphExcel
    $watch.Watch($query)
    $report.stage = 'refresh'
    Save-Report
    $book.RefreshAll()
    $app.CalculateUntilAsyncQueriesDone()
    $report.after = $table.ListRows.Count
    $report.success = $watch.Success
    $report.errors = $app.OLEDBErrors.Count
    Save-Report
    if (!$watch.Success -or $query.Refreshing -or $report.errors -ne 0) { throw 'Refresh failed' }
    foreach ($item in $connections) {
        if ($item.ole.Refreshing) { throw 'Still refreshing' }
        $item.ole.BackgroundQuery = $item.background
    }
    $report.completed = (Get-Date).ToString('o')
    $report.stage = 'save'
    Save-Report
    $book.Save()
    $book.Close($false)
    $book = $null
    $report.stage = 'done'
    Save-Report
} catch {
    $report.line = $_.InvocationInfo.ScriptLineNumber
    Save-Report
    exit 1
} finally {
    if ($book) { $book.Close($false) }
    if ($owned) { $app.Quit() }
}
