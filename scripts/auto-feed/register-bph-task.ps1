# Register disabled until the owner approves the first live run.
[CmdletBinding(SupportsShouldProcess)]
param()
$ErrorActionPreference = 'Stop'
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
if ($user -ne 'anhph\admin' -or [TimeZoneInfo]::Local.BaseUtcOffset.TotalHours -ne 7) {
    throw 'Expected anhph\admin and UTC+7'
}
$task = 'AutoFeed_BPH_Refresh'
$action = New-ScheduledTaskAction -Execute "$PSHOME\powershell.exe" -WorkingDirectory $PSScriptRoot `
    -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File ""$PSScriptRoot\refresh-bph.ps1"" -Publish -Scheduled"
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours(6).AddMinutes(45))
$settings = New-ScheduledTaskSettingsSet -Disable -Priority 7 -MultipleInstances IgnoreNew `
    -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 10) -ExecutionTimeLimit (New-TimeSpan -Minutes 20) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
if ($PSCmdlet.ShouldProcess($task, 'Register disabled daily task')) {
    Register-ScheduledTask -TaskName $task -TaskPath '\' -Action $action -Trigger $trigger -Settings $settings -Principal $principal
}
