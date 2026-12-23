# Review before running. Local machine timezone must be UTC+7.
[CmdletBinding(SupportsShouldProcess)]
param([switch]$Interactive)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node.exe).Source
$config = 'D:\AutoFeed\config.json'
if (Test-Path -LiteralPath $config) {
    $settings = Get-Content -LiteralPath $config -Raw -Encoding UTF8 | ConvertFrom-Json
}
$time = if ($settings.time) { $settings.time } else { '07:50' }
$cutoff = if ($settings.cutoff) { $settings.cutoff } else { '10:15' }
$minutes = if ($settings.timeoutMinutes) { 1 + [int]$settings.timeoutMinutes } else { 15 }
if ([TimeZoneInfo]::Local.BaseUtcOffset.TotalHours -ne 7) { throw 'Expected UTC+7' }
$action = New-ScheduledTaskAction -Execute $node -WorkingDirectory $root -Argument '--max-old-space-size=4096 --import tsx scripts/auto-feed/main.ts --scheduled'
$start = [datetime]::ParseExact($time, 'HH:mm', $null)
$end = [datetime]::ParseExact($cutoff, 'HH:mm', $null)
if ($start -ge $end) { throw 'Expected time before cutoff' }
# Fixed slots avoid cumulative drift from waiting 15 minutes after each process exits.
$triggers = @(
    for ($slot = $start; $slot -lt $end; $slot = $slot.AddMinutes(15)) {
        New-ScheduledTaskTrigger -Daily -At $slot
    }
    New-ScheduledTaskTrigger -Daily -At $end
)
$options = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes $minutes) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$options.Priority = 7
$mode = if ($Interactive) { 'Interactive' } else { 'S4U' }
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType $mode -RunLevel Limited
if ($PSCmdlet.ShouldProcess('AutoFeed', 'Register daily task')) {
    Register-ScheduledTask -TaskName AutoFeed -Action $action -Trigger $triggers -Settings $options -Principal $principal
}
