# CampusConnect verification log

Tests on 18 December 2026 used a private USB lab, Android 16, Windows Linphone and Asterisk in WSL 2. Times are local to Ulaanbaatar. Automated test calls create real PBX history entries. Keep those entries separate from human conversations when presenting results.

## Recorded results

### Profile and settings

The disposable API test covered authenticated profile changes, invalid current passwords, duplicate email rejection, role protection, password replacement and invalidation of other API sessions. It verified the update counters for new messages and tickets. TypeScript checks and the production build passed. The Android app and test package compiled. On the connected phone, navigation from Voice desk to Profile, Edit profile, Change password and back passed without saving account changes. The API health check returned 1 and both extensions were available. Delivery of message and ticket notifications on the phone still requires a live event test.

### Signal interface update

On 18 December 2026 the Android app and test APK compiled. The updated app was installed on the Android 16 phone. The [device screenshot](signal-desk.png) shows extension 1001, one ready agent, the expandable dial pad and three recent calls. The on-device keypad check opened the dial pad, verified all ten digit keys and closed it back to Voice desk.

During the first notification check the tester reported leaving the phone ringing, but Asterisk recorded 27 seconds answered. The reason for this discrepancy is unresolved. In the repeat check, the PBX explicitly cancelled the test channel in Ringing state. Incoming notification 100 was replaced by missed-call notification 102. The same app process remained running and no active channels remained. The test did not verify notification tap behavior or a manual decline.

### Local deployment checks

On 18 December 2026, the production Next.js build and Android debug build passed. The updated APK was installed on the USB phone. The launcher reused the existing Asterisk instance.

| Check | Result |
| --- | --- |
| Backend-only lifecycle | API health returned 1 after start and restart. Shutdown released TCP 3000 and 3177. The first attempt exposed a restart race. The repeat passed after adding a wait for the old process to exit. |
| Production launcher | All twelve checks passed, including SIP contacts 1001 and 2001. Running Start again kept the existing API process. |
| USB recovery | The launcher restored its removed ADB reverse mapping in 21 seconds. Address matching, ambiguous adapters and conflicting mappings passed automated checks. A physical cable change with new addresses remains untested. |
| Scope of access | Both HTTP listeners used 127.0.0.1. The phone-only rule matched the tethered address on UDP 15060, 15062 and 15063. Requests without a control token and requests with a foreign Origin returned 403. The authenticated route endpoint returned 401 when called without credentials. |
| Remaining lifecycle checks | Starting a stopped PBX, shutting down a managed PBX and a full phone-connected restart were not tested in this session. The earlier locked-screen call test preceded the APK update. Standby is opt-in after installation. |

### Call tests

| Final device check | Evidence |
| --- | --- |
| Ten-minute USB standby | From 20:36:53 to 20:46:56 the phone was sampled about once per minute. The keyguard was showing, the screen was asleep, the service was active and 1001 was reachable at all ten checks. After 602 measured seconds the PBX originated a call and Android posted the incoming alert. The answered echo call showed 389 packets each way with zero reported loss in the sample. After hang-up the incoming notice cleared, standby remained enabled and 1001 was available. This covers USB-connected standby on this device. It does not establish overnight or battery-only operation. |
| Transfer to Windows | Simulated student 1002 called simulated agent 2002. Asterisk accepted REFER to Windows Linphone 2001. After answer, 1002 and 2001 shared a bridge and 2002 was absent. Over the next sample Asterisk received 358 packets from 2001 and sent 279 to it using G.711 μ-law. Different directional totals alone do not measure packet loss. Both simulated endpoints counted seven RTCP reports. No active channels remained afterward. |

### Other checks

| Check | Observed evidence | What it establishes |
| --- | --- | --- |
| Android app to Windows | Extension 1001 called 2001. Asterisk logged 33 seconds answered. Received RTP counts rose from 567 to 1,203 on 1001 and 586 to 1,222 on 2001. Both samples reported zero loss. | Direct calling and media in both directions during the sample |
| Windows to Android app | Extension 2001 called 1001. Asterisk logged four seconds answered. | Reverse call setup and teardown. The call ended before a media sample. |
| Locked screen, initial run | At 20:27 Android rejected the independent CallStyle notification and the app crashed. The replacement uses an ordinary high-importance call notification with Answer and Decline actions. | Reproduced and corrected an Android notification failure |
| Locked screen, corrected run | At 20:30 the phone was locked and dozing. Android posted the alert, the PBX reported Ringing then Up, and the tester confirmed clear echo. A G.711 μ-law sample showed 40 sent and 40 received with zero reported loss. Standby remained active after hang-up. | Incoming alert and audio while using local standby. The phone was unlocked during the connected call. |
| SIP transfer to echo | Simulated 1002 called 2002. Asterisk accepted REFER to 6001. Both endpoints counted 257 matching peer RTP packets and four RTCP reports. The student counted 146 matching echo packets after transfer. A repeat returned 145. | Transfer, post-transfer media and RTCP feedback in the scripted lab |
| API and build | Backend workflow and access checks passed in a disposable SQLite database. TypeScript type checking passed. Gradle built the app and Android test APK. The app update installed over USB. | Successful build and automated backend checks. Compiling the Android test package alone does not exercise its UI tests. |

## Phase 3 · 19 December 2026

| Check | Observed result |
| --- | --- |
| Local startup | With the managed API and Asterisk stopped, the launcher restored the local API, SQLite access, Asterisk and the USB tunnel. Both Windows 2001 and Android 2002 registered. This was a service restart. Windows stayed running and USB stayed connected. |
| Android interface | The isolated debug copy passed six simulated call cycles, including incoming and outgoing controls. The run also covered mute, dialing and form validation. |
| Account and support workflow | A disposable API database supported registration, sign-out, chat delivery, ticket creation, assignment, resolution and reopening. Android posted message and ticket notifications 103 and 104. Backend tests, type checking and lab network tests passed. |
| Android echo | The tester confirmed clear echo. Asterisk sampled 1,005 RTP packets received and 1,005 sent on 2002 with G.711 μ-law and zero reported loss. |
| Android transfer | The first attempt returned SIP 603 before answer. On retry, Android 2002 answered simulated caller 1002 and transferred to Windows 2001. Asterisk showed 1002 and 2001 in the same bridge with 2002 absent. Over seven seconds Asterisk received 361 G.711 μ-law packets from Windows and sent 308. The caller counted eight RTCP reports across the call. The test verified media flow with a generated tone. |
| Cleanup | No active channels remained. The temporary agent API session was revoked and both test packages were removed. The regular app and its USB API mapping remained installed. |

## Phase 4 · 19 December 2026

The rehearsal used the regular CampusConnect Android app on extension 1001 and Windows Linphone on 2001. The APK on disk and the installed base APK had matching SHA-256 hashes. The launcher retained the original 09:39:46 relay deadline.

| Check | Result |
| --- | --- |
| USB API recovery | With the PBX idle, removal of the project's TCP 3000 mapping was confirmed. The launcher restored it within 16.6 seconds. The API health check returned 1. |
| Physical reconnect | At 09:02:36 the panel reported the phone absent. It detected the phone and API tunnel at 09:03:03, tethering and relay at 09:03:21 and the phone-only rule at 09:03:36. After manual student sign-in both SIP contacts became available. This test included user action. |
| 1001 called 2001 | Asterisk recorded 34 answered seconds. The tester heard clear speech both ways. During the live sample each leg gained 268 received and 268 sent RTP packets. A later snapshot showed 341 received and 365 sent on 1001, with the reciprocal counts on 2001. Both legs showed G.711 μ-law and zero reported loss in that snapshot. |
| 2001 called 1001 | The first call went unanswered. On retry, both channels were Up and Asterisk recorded four answered seconds using μ-law. The call ended before the monitor could measure a five-second interval. No reverse-call packet delta is claimed. |
| Hang-up | Asterisk reported zero active calls and channels. The launcher reported ready for another test. |
| Monitor and network tests | Five checks passed under `node --test lab/demo.test.mjs lab/network.test.mjs`. These include mismatched bridges, agent departure, bidirectional counter growth, USB subnet selection and tunnel mappings. |

### Android audio retest · 19 December

During the earlier incoming calls, Android logged repeated AudioTrack playback callback errors. The updated build delegates ringing to Android's call notification channel. Android 12 and newer select the communication device directly. Earlier versions retain the Linphone device selector.

On Android 16, the test call to 1001 posted notification 100 on the system ringtone channel. Android logged speaker selection, earpiece selection and release of the route. The same app process remained running, the incoming alert cleared and Asterisk returned to zero active calls. A sample recorded 1,267 G.711 μ-law packets each way with zero reported loss. The earlier repeated AudioTrack errors did not appear in the app log during this test. Packet counts and routing logs alone cannot establish clarity or loudness.

The tester confirmed the new ringtone was clear and loud enough. The speaker still sounded rushed or crackly. A second build capped application playback gain at −4 dB on the built-in speaker. The tester reported very faint or missing sound even though Android logged the speaker selection. The third build removes the cap, selects the Linphone output device as well as the Android communication route, and directs hardware volume keys to the call while connected.

The tester confirmed that the speaker worked again on the third build (f308fab). The installed APK matched the local build. No additional RTP sample was captured for that listening check.

If distortion returns, use headphones on Windows 2001. With Android on speaker, mute its microphone and speak into the Windows microphone. Compare the same phrase with mute off, then switch to the earpiece. Distortion with Android muted points toward the playback path. Distortion only with both microphones open suggests feedback or echo processing.

## Production web checks · 19 December 2026

Vercel reported deployment `dpl_ER3BK3fpJ1Nx11a3C9Lq9stT63ju` ready in Tokyo. The dashboard and API health endpoint returned 200. An anonymous profile request returned 401. The administrator signed in and retrieved the expected profile, analytics and ticket list. Logout succeeded and reusing the revoked session returned 401. Voice provisioning returned 503 as expected in hosted mode. These checks created no tickets and placed no calls.

## Android and dashboard synchronization · 19 December 2026

The online Android build installed as `edu.campus.connect.online` alongside the USB calling app. An Android instrumentation test registered Demo Student through the production HTTPS API and created one ticket titled “Demo: Android dashboard sync”. After the test package was removed, the online app restored the student session on cold start and displayed the ticket.

A separate browser session signed in to the production admin dashboard. Tickets displayed the same subject and People displayed Demo Student. The administrator signed out after verification. The student and ticket remain available for the demonstration. No voice calls, Firebase notifications or message exchanges were tested during this check.

### Live messaging and ticket management

In a follow-up test, Demo Student (1002) sent a message to Campus Admin (9001) from the installed Android app. The administrator read it in the production web dashboard and replied. Both messages were visible on the phone and an independent API read returned exactly one copy of each.

The administrator created Demo Support (2001) in the online directory. A separate login confirmed the agent role. The administrator assigned demo ticket #1 to Demo Support, then resolved it from the dashboard. The Android ticket view displayed the assignee and each new status. Demo Student reopened the ticket on Android. The administrator API confirmed the ticket returned to open with no assigned agent.

The test left two demo messages and the agent account in the hosted database. The online agent account is separate from the local Linphone extension with the same number. This test covered foreground synchronization. It did not use Firebase or SIP.

## How to repeat the checks

1. Use the [setup guide](SETUP.md). Keep Asterisk running and confirm the correct accounts are registered before a physical call.
2. Run `.\android\check-standby.ps1 -Extension 1001` from the root to observe permissions, service state, lock screen and registration. Check again during ringing for CallNotice and after hang-up for its removal.
3. For a live conversation, compare `wsl -d CampusConnect -- asterisk -rx "pjsip show channelstats"` twice during a call. Exchange speech in both directions. Record the actual codec and counts. Report loss only for the measured interval.
4. For isolated transfer checks follow the [PBX instructions](../pbx/README.md#local-blind-transfer-test). The script requires spare lab extensions. Only run the Windows variant with the recipient ready to answer.
5. In backend run `npm.cmd test` and `npm.cmd run check`. In android run `.\gradlew.bat :app:assembleDebug :app:assembleDebugAndroidTest`.

## Remaining acceptance checks

- Repeat the transfer with a human caller and confirm intelligible speech in both directions after the transfer.
- Check launcher recovery after an actual Windows reboot. Service restart and physical USB recovery have been tested separately.
- Separately test notification interaction without unlocking on the actual device if that behavior is required. An alert posted while locked does not demonstrate answering without unlocking.
- Demonstrate a real conversation live for grading. Keep screenshots of the desk, call screen, packet statistics and completed history entry free of passwords, personal chats and unrelated notifications.
