# Run in an elevated PowerShell window after starting the relay as a normal user.
# This script neither launches the relay nor changes the firewall profile.
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][int]$RelayPid
)
$ErrorActionPreference='Stop'
$relay=Get-Process -Id $RelayPid
$nodePath=(Join-Path $env:ProgramFiles 'nodejs\node.exe')
if ($relay.Path -ne $nodePath) { throw 'Expected the Node.js installation in Program Files.' }
$command=(Get-CimInstance Win32_Process -Filter "ProcessId=$RelayPid").CommandLine
$pattern='(?i)\s"?pbx[/\\]relay\.mjs"?\s+(?<pc>[\d.]+)\s+(?<phone>[\d.]+)(?:\s+(?<until>\d{13}))?\s*$'
if ($command -notmatch $pattern) { throw 'Expected node pbx/relay.mjs PC-IPv4 PHONE-IPv4.' }
$pc=$Matches.pc
$phone=$Matches.phone
$until=$Matches.until
foreach ($value in @($pc,$phone)) {
    if ($value -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' -or
        ([ipaddress]$value).ToString() -ne $value) { throw 'Use private IPv4 addresses.' }
}
if ($pc -eq $phone) { throw 'Use two distinct addresses.' }
$network=Get-NetIPAddress -AddressFamily IPv4 -IPAddress $pc
$adapter=Get-NetAdapter -InterfaceIndex $network.InterfaceIndex
if ($adapter.InterfaceDescription -notmatch 'RNDIS|Remote NDIS|USB.*Ethernet|USB.*Network') {
    throw 'Cannot identify the USB tethering adapter. No rule added.'
}
$profile=(Get-NetConnectionProfile -InterfaceIndex $network.InterfaceIndex).NetworkCategory.ToString()
if ($profile -notin @('Public','Private')) { throw 'Use a private lab connection.' }
$ports=15060,15062,15063
foreach ($port in $ports) {
    if (!(Get-NetUDPEndpoint -LocalAddress $pc -LocalPort $port -OwningProcess $RelayPid)) {
        throw "Relay is missing UDP $port"
    }
}
$deadline=$relay.StartTime.ToUniversalTime().AddHours(1)
if($until){
    $limit=[DateTimeOffset]::FromUnixTimeMilliseconds([long]$until).UtcDateTime
    if($limit -lt $deadline){$deadline=$limit}
}
if ($deadline -le [DateTime]::UtcNow -or $relay.HasExited) { throw 'Relay has expired.' }
$name="CampusConnect-Lab-$RelayPid"
if (Get-NetFirewallRule -PolicyStore ActiveStore -Name $name -ErrorAction SilentlyContinue) {
    throw 'This relay already has a rule.'
}
if (!$PSCmdlet.ShouldProcess("$phone to $pc on $($adapter.Name)", "Allow Node.js inbound UDP $ports until $($deadline.ToLocalTime())")) {return}
New-NetFirewallRule -PolicyStore ActiveStore -Name $name -DisplayName $name -Direction Inbound `
    -Action Allow -Profile $profile -InterfaceAlias $adapter.Name -Program $nodePath `
    -Protocol UDP -LocalAddress $pc -RemoteAddress $phone -LocalPort $ports | Out-Null
try {
    Write-Host "Rule $name active until $($deadline.ToLocalTime()) or relay exit. Keep this shell open."
    while (!$relay.HasExited -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Seconds 1 }
} finally {
    Remove-NetFirewallRule -PolicyStore ActiveStore -Name $name
}
