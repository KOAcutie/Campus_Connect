# Read-only checks for a local USB lab phone. Does not place calls or change permissions.
param([ValidatePattern('^[12][0-9]{3}$')][string]$Extension='1001')
$ErrorActionPreference='Stop'
$package='edu.campus.connect'
if ((adb get-state) -ne 'device') { throw 'Connect one authorized Android device over USB.' }
$reverse=adb reverse --list
$permissions=adb shell dumpsys package $package
$services=adb shell dumpsys activity services $package
$power=adb shell dumpsys power
$policy=adb shell dumpsys window policy
$notices=adb shell dumpsys notification | Select-String 'NotificationRecord.*pkg=edu\.campus\.connect\s'
$contacts=wsl -d CampusConnect -- asterisk -rx 'pjsip show contacts'
if ($LASTEXITCODE -ne 0) { throw 'Cannot query the local Asterisk instance.' }
[pscustomobject]@{
    Extension=$Extension
    ApiTunnel=[bool]($reverse -match 'tcp:3000 tcp:3000')
    NotificationsAllowed=[bool]($permissions -match 'POST_NOTIFICATIONS: granted=true')
    MicrophoneAllowed=[bool]($permissions -match 'RECORD_AUDIO: granted=true')
    StandbyService=[bool]($services -match 'isForeground=true.*foregroundId=101')
    StandbyNotice=[bool]($notices -match '\bid=101\b')
    CallNotice=[bool]($notices -match '\bid=100\b')
    ScreenAsleep=[bool]($power -match 'mWakefulness=(Dozing|Asleep)')
    KeyguardShowing=[bool]($policy -cmatch '^\s+showing=true')
    SipAvailable=[bool]($contacts -match "Contact:\s+$Extension/sip:.*\sAvail\s")
}
