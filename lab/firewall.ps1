param([Parameter(Mandatory)][int]$RelayPid)
$ErrorActionPreference='Stop'
$helper=(Resolve-Path "$PSScriptRoot\..\pbx\allow-usb-lab.ps1").Path
$argsList='-NoProfile -NonInteractive -File "'+$helper+'" -RelayPid '+$RelayPid
Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Verb RunAs -WindowStyle Hidden -ArgumentList $argsList
