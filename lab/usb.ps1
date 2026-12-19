param([int]$RelayPid=0)
$ErrorActionPreference='Stop'
$adapters=@(Get-NetAdapter | Where-Object {
    $_.Status -eq 'Up' -and $_.InterfaceDescription -match 'RNDIS|Remote NDIS|USB.*Ethernet|USB.*Network'
} | ForEach-Object {
    Get-NetIPAddress -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
      Select-Object IPAddress,PrefixLength
})
$allowed=$false
if ($RelayPid -gt 0){
    $rule=Get-NetFirewallRule -Name "CampusConnect-Lab-$RelayPid" -PolicyStore ActiveStore -ErrorAction SilentlyContinue
    $allowed=($null -ne $rule -and $rule.Enabled -eq 'True' -and $rule.Action -eq 'Allow')
}
@{adapters=$adapters;allowed=$allowed} | ConvertTo-Json -Compress
