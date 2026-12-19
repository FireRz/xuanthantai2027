$ErrorActionPreference = 'Stop'
$payload = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
$app = New-Object -ComObject Outlook.Application
if ($app.GetNamespace('MAPI').Accounts.Count -lt 1) { throw 'No Outlook account' }
$mail = $app.CreateItem(0)
$mail.To = $payload.to
$mail.Subject = $payload.subject
$mail.Body = $payload.body
$mail.Send()
