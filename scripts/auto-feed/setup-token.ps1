$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/credential.ps1"
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $rng.GetBytes($bytes)
    $secret = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    [FeedCredential]::Store($secret)
    if ([FeedCredential]::Read() -cne $secret) { throw 'Credential verification failed' }
    [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($secret))).Replace('-', '').ToLowerInvariant()
} finally {
    $rng.Dispose()
    $sha.Dispose()
    [Array]::Clear($bytes, 0, $bytes.Length)
    $secret = $null
}
