# CampusConnect installation and user guide

**Configured computer** — use the [one-click launcher](LAUNCHER.md). The manual commands below are for setup or individual diagnostics. Avoid starting a second API or relay while the launcher is managing them.

Use PowerShell in the project root unless a step changes directory. Keep separate terminals for Asterisk, the relay, its temporary firewall rule and Next.js. If this PC is already configured, use the checks in step 1 and start only the missing services.

## 1. Check the lab

Use Windows with WSL 2, Node.js 24.15 or newer, npm, Linphone desktop, JDK 17, Android SDK 36 with platform tools, and an ARM64 Android 9+ phone. The physical test device ran Android 16. Authorize USB debugging on your own computer and enable USB tethering on a trusted lab connection.

```powershell
adb devices
adb shell ip -4 addr show usb0
Get-NetIPConfiguration | Format-Table InterfaceAlias,InterfaceDescription,IPv4Address
wsl -d CampusConnect -- asterisk -rx "core show uptime"
adb reverse --list
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

The phone should appear as device. Identify the phone address on usb0 and the PC address on the USB network adapter. Addresses can change when reconnecting. Confirm that only the intended phone is connected. If the phone names its tethering interface differently, use `adb shell ip -4 addr` to identify it.

## 2. Prepare Asterisk

On a fresh PC, create a dedicated Ubuntu 24.04 WSL 2 distribution named CampusConnect. See [PBX setup](../pbx/README.md) for details. The setup script installs Asterisk, creates lab secrets and replaces configuration in this guest. Use it only on the dedicated instance with Asterisk stopped. Skip setup on an already configured PC.

```powershell
wsl -d CampusConnect -u root -- bash pbx/setup.sh
wsl -d CampusConnect -u root -- bash pbx/start.sh
```

Leave the start terminal running. From another terminal run `wsl -d CampusConnect -- hostname -I`. Use the current private guest IPv4 address for the Windows Linphone SIP domain and proxy on UDP 5060. Set the username and authentication ID to 2001. Obtain its SIP password privately using the Windows Linphone section of the PBX guide. The web login and the SIP password are separate. Avoid displaying either on the projector.

## 3. Connect the phone to the PBX

Use an ordinary PowerShell window. Enter the actual addresses you checked in step 1. The relay exits after one hour. If the existing relay still works, skip starting a second copy.

```powershell
$pc = Read-Host 'PC USB IPv4 address'
$phone = Read-Host 'Phone USB IPv4 address'
node pbx/relay.mjs $pc $phone
```

In a separate window identify the relay process. Check the addresses and the process name before opening the firewall.

```powershell
Get-NetUDPEndpoint -LocalPort 15060 | Format-Table LocalAddress,OwningProcess
```

If Windows blocks the incoming packets, open an administrator PowerShell in the project root. Use the process ID from the PC USB address row. Review the preview first. The helper allows only this Node.js program, USB adapter, address pair and UDP ports 15060, 15062 and 15063. It does not launch Node.js as administrator.

```powershell
$relayId = [int](Read-Host 'Relay process ID')
.\pbx\allow-usb-lab.ps1 -RelayPid $relayId -WhatIf
.\pbx\allow-usb-lab.ps1 -RelayPid $relayId -Confirm
```

Keep the helper open until the relay exits so its cleanup runs. A forced termination can leave an ActiveStore rule behind. Check the named rule in step 7. Do not create a general inbound Node.js exception.

## 4. Start the mobile API and dashboard

In a new ordinary window set the PC USB address again. On first setup use the mobile seed script below with a fresh database. Skip the separate single-admin bootstrap from the standalone API guide. Run npm ci only for a new installation or a changed dependency lockfile.

```powershell
$pc = Read-Host 'PC USB IPv4 address'
Set-Location backend
npm.cmd ci
$env:CAMPUS_DB = 'data/mobile.sqlite'
$env:CAMPUS_VOICE_SERVER = "${pc}:15060"
$env:CAMPUS_CDR_SYNC = '1'
node scripts/mobile-lab.ts
npm.cmd run build
npm.cmd start
```

For later runs restore the three environment variables and use npm.cmd start. A changed PC address requires restarting the API with the updated value. Open [the dashboard](http://127.0.0.1:3000/) on the PC. The seed script stores the original lab logins privately in backend/data/mobile-credentials.json. Never put this file or its contents in the submission.

## 5. Install Android

The local submission archive includes the tested ARM64 debug build. From the extracted CampusConnect folder, run `adb -d install -r apk/CampusConnect-debug.apk` with the authorized phone connected. If you use this file, skip the build and install commands below. A fresh build may have a different signing key. Use a separate test phone if an existing installation has a different signature and contains data you need.

Set JAVA_HOME to JDK 17 and configure the SDK through ANDROID_HOME or android/local.properties. From another window run the following. The first Gradle build needs access to dependency repositories.

```powershell
Set-Location android
.\gradlew.bat :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse --list
```

If tcp:3000 is absent, run `adb reverse --no-rebind tcp:3000 tcp:3000`. The API tunnel and USB tethering serve different functions. Recheck both after reconnecting. Installing an update stops foreground standby, so re-enable it after installation.

## 6. Use the app

| Task | Action |
| --- | --- |
| Sign in | Open CampusConnect. Use the seeded student for 1001 or create a student account with a unique password of at least 12 characters. New users receive their own extension. |
| Call an agent | Wait for Available. Dial 2001 and grant microphone access. Have the Windows user answer. Exchange different phrases, then tap End call. |
| Use the queue | Dial 6000. Asterisk rings available queue members. The desk shows ready agent and waiting caller counts. |
| Check your microphone | Call 6001, speak and listen for your own voice. End the echo call before calling a person. |
| Receive a call | Under Profile allow incoming alerts and enable background calls. Keep the ongoing notification. Press Home, lock the phone and call the student's actual extension from Windows. Expand the alert for Answer or Decline. Unlock if Android asks. |
| Transfer | As an agent during a connected call, choose another ready queue agent and confirm Transfer. The original agent leaves before the recipient answers. |
| Follow up | Open History to inspect completed calls. Use Messages to contact staff or Tickets to submit a support request. Sign in on the PC as admin to assign or resolve a ticket. |

If the desk is offline, check `wsl -d CampusConnect -- asterisk -rx "pjsip show contacts"` and `.\android\check-standby.ps1 -Extension 1001` from the root. Substitute the current extension. A working API with failed voice usually points to the relay, its addresses or SIP registration. Disconnect any standalone softphone using the same extension. Retry Profile → Reconnect voice. See [Android testing](../android/README.md) for detailed checks.

## 7. End the lab

End calls, sign out of CampusConnect and disconnect the desktop account. Stop the relay with Ctrl+C. Allow the firewall helper to finish. In the same administrator window verify that the rule is gone. If the helper was interrupted and this lab rule remains, remove that specific rule.

```powershell
Get-NetFirewallRule -PolicyStore ActiveStore -Name "CampusConnect-Lab-$relayId" -ErrorAction SilentlyContinue
# Only if this relay has stopped and its own rule remains
Remove-NetFirewallRule -PolicyStore ActiveStore -Name "CampusConnect-Lab-$relayId" -Confirm
```

Stop the project API with Ctrl+C. Remove the lab tunnel with `adb reverse --remove tcp:3000` if you created it. Stop the dedicated PBX with `wsl -d CampusConnect -- asterisk -rx "core stop gracefully"`. Turn off USB tethering when finished.
