[CmdletBinding(SupportsShouldProcess)]
param()
if ($PSCmdlet.ShouldProcess('AutoFeed', 'Remove scheduled task')) {
    Unregister-ScheduledTask -TaskName AutoFeed -Confirm:$false
}
