# CampusConnect defense rehearsal

## Before the examiner arrives

1. Connect a USB-authorized Android phone, turn on USB tethering and open **Start CampusConnect.bat**. Approve only the expected temporary phone rule. Check the [control panel](http://127.0.0.1:3177/) for enough time to finish both calls.
2. Use the existing student account on Android. The initial lab email is `student@campus.test`. On a newly seeded installation the private credentials are in `backend/data/mobile-credentials.json`. Use the current password if you changed it. Keep this file off the projector and out of the submission.
3. Check that the Voice desk shows 1001, Windows Linphone shows 2001 and all launcher checks pass. Use headphones to avoid acoustic feedback. A call to 6001 can check the microphone and speaker before the live demonstration.
4. Open [the printable guide](demo.html) and a PowerShell window in the project root. Keep personal notifications hidden.

## Five-minute demonstration

| Time | Action | What to explain |
| --- | --- | --- |
| 0:00–0:40 | Show the diagram and the student directory. | A student reaches school IT by extension. Asterisk connects the two clients. The web API manages accounts, support tickets and call records. |
| 0:40–1:50 | Run `node lab/demo.mjs`. Call 2001 from 1001 and answer on Windows. | Show ringing and answer. Each person chooses a phrase and the other repeats it. Show the timer and codec. Try mute, then unmute. |
| 1:50–2:30 | Show both rows of packet counts. Hang up on Android. | The counters are from Asterisk's perspective. Each row must show packets sent and received. The spoken exchange establishes intelligibility. |
| 2:30–3:40 | Start the monitor again. Call 1001 from Windows. Answer on Android, exchange speech and end on Windows. | Explain how SIP registers an endpoint, starts the call and ends it. Identify RTP, RTCP and G.711 in the guide. |
| 3:40–4:30 | Show the completed history entry and a support ticket. | A ticket lets the student follow up after the call. The audio does not pass through the ticket API. |
| 4:30–5:00 | Check that Asterisk has no remaining active channels. | Explain the limits of the private USB network and why the PBX remains separate from web hosting. |

The monitor waits two minutes and reads Asterisk counters without making calls or recording audio. It samples over about five seconds. Keep speaking for at least 15 seconds after answering. A timeout means it did not verify the sample. Check both registrations and inspect the raw data before drawing conclusions.

```powershell
wsl -d CampusConnect -- asterisk -rx "pjsip show contacts"
wsl -d CampusConnect -- asterisk -rx "pjsip show channelstats"
wsl -d CampusConnect -- asterisk -rx "core show channels count"
```

## Recovery rehearsal

End calls before disconnecting USB. Wait for the panel to show the device is absent. Reconnect the same phone and turn tethering back on. Verify the tunnel, phone-only rule, relay deadline and both registrations. Approve a replacement phone-only rule if prompted. In Android use **Profile → Voice → Reconnect** if automatic registration fails.

For a separate Windows reboot test, save other work, stop the lab and restart Windows when convenient. Reopen Linphone and the launcher, restore tethering, and compare Linphone's server address with the current WSL address. Record the outcome only after completing a new two-way call. A service restart alone cannot establish reboot recovery.

## Submission map

| Deliverable | Location |
| --- | --- |
| Android app | `apk/CampusConnect-debug.apk` in the local submission archive. ARM64 Android 9 or newer. |
| Architecture and call flow | [Network diagram](architecture.svg) and [protocol explanation](demo.html) |
| Project description | [Overview](../README.md) and [project plan](../PROJECT_PLAN.md) |
| Screenshots | [Voice desk](signal-desk.png) and [connected call](connected.png) from earlier test builds |
| Source and configuration | `android/`, `backend/`, `lab/` and `pbx/` |
| Installation and use | [Setup](SETUP.md) and [launcher](LAUNCHER.md) |
| Test evidence | [Verification log](TESTS.md) |
