# CampusConnect Android lab

The debug build targets ARM64 Android 9 or later. It uses Kotlin, Jetpack Compose, Material 3 and the Linphone Android SDK inside the app. The SIP server remains Asterisk PJSIP. Incoming calls can use opt-in standby over a trusted USB lab connection. SIP and RTP are unencrypted. Do not expose it to the internet. See the [full lab setup](../docs/SETUP.md) for first installation.

## Build and install

From this directory with JDK 17, Android SDK 36 and the USB-authorized device connected:

```powershell
.\gradlew.bat :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse --no-rebind tcp:3000 tcp:3000
```

Use adb reverse --list to check an existing mapping. It is independent of USB tethering. The mapping lets the app reach the locally bound Next.js server. It can disappear when the cable is disconnected.

## Run the backend

From the backend folder, after installing its dependencies:

```powershell
node scripts/mobile-lab.ts
$env:CAMPUS_DB='data/mobile.sqlite'
$env:CAMPUS_VOICE_SERVER='10.246.6.69:15060'
$env:CAMPUS_CDR_SYNC='1'
npm.cmd run build
npm.cmd start
```

Replace the example server IP with the PC USB adapter address. Install the current PBX configuration from ../pbx first. Use the existing server if already running. History refreshes from the local Asterisk log on demand, including older test calls. Open backend/data/mobile-credentials.json privately for the four original lab logins. The ignored plaintext file is for local testing only. Never share or commit it.

## Voice test

### Access and call screens

Sign in with your campus email and password. Show reveals the password until you hide it or submit. For registration, choose New student? Create account, enter your name and email and confirm the password. Use a password of 12 to 128 characters. No separate Linphone account is required.

Incoming calls show the caller name or extension when available. Use the red Decline or lime Answer button. During a connected call the timer and audio statistics appear below the caller. Mute and Speaker highlight when active. Tap Unmute or Earpiece to switch back. The red End call button remains below the controls. Eligible agents can still transfer a call after confirming the destination.

### CampusConnect Online

The optional online app uses the [hosted help desk](https://campusconnect-three-neon.vercel.app/) over HTTPS. Install it alongside the USB app. Its Android package, sign-in session and server accounts are separate. It does not copy lab accounts, messages or passwords to the hosted database.

From the android folder, build and install the online target with the following commands.

```powershell
.\gradlew.bat -PonlineDesk :app:assembleDebug
adb -d install -r app/build/online/outputs/apk/debug/app-debug.apk
```

Open **CampusConnect Online** and register a student account or sign in with an existing hosted account. Use Tickets to submit a request and Messages to contact staff. Administrators can manage the same records in the web dashboard. Use Profile to manage the account and enable foreground notifications. These require the app to be open. No Firebase service is configured.

Keep using **CampusConnect** for calls, the live queue, standby and local call history. The online app does not register a second SIP endpoint or depend on a USB API tunnel. To rebuild the local app, omit the onlineDesk flag.

### Call audio

Allow notifications and keep the Incoming calls channel audible. CampusConnect requests the phone's default ringtone and respects Android's silent mode and Do Not Disturb. For an incoming call, adjust ring volume in Android settings. During a connected call, tap Speaker or Earpiece and use the phone's volume buttons to adjust that output. The app does not raise the system volume.

To check the two outputs separately, call 6001. Speak briefly on the earpiece, hold the phone away from your ear and switch to Speaker, then switch back. The echo extension intentionally repeats your voice. For a conversation with Windows 2001, use a headset on the PC or separate the devices to avoid acoustic feedback.

While Speaker is active, the button reads **Earpiece** so you can switch back. Android can remember separate volume levels for these outputs. To adjust the speaker, use the hardware keys after switching and while the call is connected. Mute controls the microphone only.

### Optional isolated screen test

Use a USB-authorized, unlocked test phone. From the android directory, build a temporary copy with its own application ID. These steps exercise the interface using a simulated caller. They do not measure audio.

```powershell
.\gradlew.bat -PisolatedUi :app:assembleDebug :app:assembleDebugAndroidTest
adb -d install -r app/build/isolated/outputs/apk/debug/app-debug.apk
adb -d install -r app/build/isolated/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb -d shell am instrument -w edu.campus.connect.uitest.test/edu.campus.connect.CallScreenTest
```

The isolated APKs are built under app/build/isolated. The regular debug build remains under app/build/outputs. Verify that the applicationId in the regular output-metadata.json is edu.campus.connect before distribution.

### Voice desk and directory

The Signal design keeps the CampusConnect name. The Voice desk opens in cream, teal and lime. Switch to Dark mode in Profile to save a different preference on this device. Tap **Call IT Help Desk** for the queue or **Dial extension** for the four-digit keypad. Tap **Close dial pad** or use Back to return to recent calls. The arrow and direction label show whether a call came in or went out. Use the handset next to a recent entry to call it again. **View all** opens the PBX history.

When an incoming call rings on the device and ends unanswered, the latest missed-call alert opens History. The PBX supplies the history independently. Anonymous test calls without a four-digit caller ID can trigger a notification without creating a matching history row. The app cannot detect missed calls while disconnected.

1. Enable USB tethering and check the PC's USB IPv4 address and Android usb0 address. See ../pbx/README.md for relay operation. For USB, use the PC USB address in place of the Windows Wi-Fi IP and the phone USB address in place of its Wi-Fi IP. Scope any approved temporary firewall rule to that USB adapter and phone only.
2. Leave the PC softphone on extension 2001. Disconnect the standalone Android Linphone account for 1001 before registering CampusConnect. Each extension accepts a single contact.
3. Sign in as student@campus.test or select New student? Create account. Enter your name, email and a unique lab password of at least 12 characters. Wait for Available. Automatic voice setup requires the USB relay and Asterisk. If setup fails, use Reconnect voice under Profile. The encrypted session is restored for up to 12 hours. Use Sign out when done.
4. Choose Dial extension to call 6001 for echo or 2001 for Windows. Directory lets you search for a contact by name or extension. Grant microphone access for the call. End the call, then call 1001 from Windows. On the visible Voice desk, queue status updates about every five seconds and recent calls and contacts update about every 15 seconds. Messages, tickets and history update automatically on their own screens.
5. The History tab polls every five seconds while visible. Sign out before switching back to Linphone. To remove the API tunnel run adb reverse --remove tcp:3000.

## Local feature checks

### Messages

The inbox lists active conversations first. Search by contact, extension or recent preview. Use the pencil to choose a contact. Open a thread to see dated replies, use the handset to call that contact or type in the bottom composer. Drafts stay in memory while navigating within the signed-in session. Back returns to the inbox. The down arrow jumps to the latest message in a long thread.

### Tickets

Filter by Open, Assigned or Resolved. Tap a card to expand the description and see actions allowed for your role. Students can create tickets with New ticket and reopen resolved tickets. Agents can claim an open ticket or resolve one assigned to them.

### History

Search by name or extension. Call records are grouped by day, with separate filters for missed, incoming and outgoing calls. The handset returns a personal call. Administrators can also see other users' calls with both endpoints listed.

The voice desk displays the live readiness and waiting counts for queue 6000. During a connected call, agents and admins can select another ready queue member and confirm a blind transfer. This hands off the caller without a consultation call. For a physical test, use three separate extensions and devices. Keep Windows on 2001, sign into Android as the agent for 2002 and have a third endpoint call 2002. Transfer to 2001, answer on Windows and verify speech in both directions. The single-phone USB relay cannot serve two Android clients at once.

Use the admin entry in the private credentials file to sign in on the PC at http://127.0.0.1:3000/. On Android, open Messages and choose Campus Admin. Messages in an open thread use long polling. The contact list and ticket list refresh about every three seconds. The web dashboard refreshes its summary about every eight seconds.

As a student, submit a ticket. Assign it to an agent on the web, resolve it, then select Resolved on the phone and reopen it. Agents can set their own availability in Profile. This status is independent of queue membership and SIP connectivity.

### Profile and settings

Profile displays the account initials, name, email, role and extension. Under Account, Edit profile changes the display name and sign-in email. Both edits and password changes require the current password. A new password must be different and 12 to 128 characters long. Changing it invalidates other API sessions. The app login and PBX credentials are separate. The original lab credentials file is not updated when you edit your account.

Voice shows SIP status, connection controls, agent availability for agents, and the Background calls switch. Use Notifications to manage Android notification permissions or opt in to New messages and Ticket updates for the current account on this phone. Alerts check for changes about every 15 seconds while the app is visible or standby is running. They pause during calls. The first check establishes a baseline. Alerts summarize changes since the previous check and open the matching tab. Ticket changes include your own edits and all tickets visible to your role.

Dark mode is saved on this phone. About shows the installed version. Sign out asks for confirmation before ending the session.

### Receive a local call with the screen locked

1. Keep USB tethering, the API tunnel and the voice relay running. Check that Profile shows Available.
2. Choose Enable alerts and allow notifications. Verify that Background calls is switched on. Check for the ongoing CampusConnect notification. If you previously blocked notifications, use Android notification settings and return to Profile.
3. Press Home, lock the phone, then call its extension from the desktop. Check that the incoming call offers Answer and Decline. Android may require unlocking to interact. Answer, speak in both directions, then end the call and check that the incoming alert disappears.
4. Choose Stop background mode from the notification or switch off Background calls in Profile to end standby. Incoming calls may still appear while the app is open. Disconnect voice or sign out to disconnect from the PBX.

From the project root, run `./android/check-standby.ps1 -Extension 1001` in PowerShell with one authorized phone. Substitute your extension. Run it again during ringing to check CallNotice. A posted notification alone does not prove the user saw or heard it.

Standby uses a user-started foreground service for local SIP registration. Removing the task from Recents stops standby. The service checks the API session every minute while reachable. Notification visibility and power management depend on the device. There is no wake-up after process termination, encrypted calling or public deployment in this build. Check the Linphone SDK license before distribution.

For a disposable workflow test, close the regular app and stop the managed API and USB tunnel first. Install both isolated APKs above and enable notifications for the test copy. From backend, run `node test/android-workflow.ts --isolated`. The test uses a temporary database and USB API mapping. Restart the launcher afterward.
