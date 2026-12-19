# CampusConnect

The [online dashboard](https://campusconnect-three-neon.vercel.app/) and [CampusConnect Online for Android](android/README.md#campusconnect-online) share hosted accounts, messages and tickets. The separate USB app below provides voice calls. Each app has its own login and data.

CampusConnect is a local IT help desk for students and support staff. The native Android app makes and receives SIP calls, shows queue status, exchanges messages and tracks tickets. The Windows desktop runs the web dashboard and a Linphone agent endpoint. Asterisk bridges calls inside a dedicated WSL 2 guest.

On the configured PC, enable USB tethering and double-click **Start CampusConnect.bat**. Approve the temporary phone-only rule in Windows. Check the [local control panel](http://127.0.0.1:3177/) and [admin dashboard](http://127.0.0.1:3000/). End calls and run **Stop CampusConnect.bat** to finish. See [launcher instructions](docs/LAUNCHER.md) for first setup, recovery and service ownership.

[Installation and user guide](docs/SETUP.md) · [Printable demonstration guide](docs/demo.html) · [Test evidence](docs/TESTS.md) · [Project notes](PROJECT_PLAN.md)

For the final demonstration, open [the examiner's guide](docs/demo.html) in a browser and use the [rehearsal checklist](docs/REHEARSAL.md). Run `node lab/demo.mjs` from the project root to display live RTP packet growth for extensions 1001 and 2001.

![CampusConnect architecture](docs/architecture.svg)

## Where to look in the source

| Function | Implementation |
| --- | --- |
| Android screens and user actions | [MainActivity.kt](android/app/src/main/java/edu/campus/connect/MainActivity.kt) |
| SIP, codecs, audio devices and call statistics | [Voice.kt](android/app/src/main/java/edu/campus/connect/Voice.kt) |
| Standby and incoming notifications | [VoiceService.kt](android/app/src/main/java/edu/campus/connect/VoiceService.kt) and [CallAlert.kt](android/app/src/main/java/edu/campus/connect/CallAlert.kt) |
| Session, desk data and API requests | [Desk.kt](android/app/src/main/java/edu/campus/connect/Desk.kt) |
| API and local voice provisioning | [API](backend/src/api.ts) and [PBX integration](backend/src/voice.ts) |
| Routing and voice transport | [Dialplan](pbx/extensions.conf), [endpoints](pbx/pjsip.conf), [queue](pbx/queues.conf), [media](pbx/rtp.conf) and [relay](pbx/relay.mjs) |

## What happens during a call

1. The student signs in to CampusConnect. The API verifies the account and provisions its private PBX extension. No public Linphone account is required.
2. The SDK sends SIP REGISTER through the Windows relay. Asterisk challenges the request, validates the authenticated retry and stores the reachable contact.
3. Dialling 2001 starts an INVITE. SDP describes the audio ports and supported codecs. Asterisk creates a separate SIP leg to the agent. Ringing is followed by a successful response and ACK when the agent answers.
4. The endpoints encode speech into RTP packets. Asterisk bridges the legs because direct media is disabled. RTCP reports support quality monitoring. The Android screen shows elapsed time, the current codec and SDK-reported packet loss when available.
5. Either party can hang up. SIP BYE ends an established call. Asterisk writes a call record and the backend imports it for History.

## Scope

The lab carries unencrypted voice and signalling over a trusted USB connection. The relay supports one phone and one audio call at a time. Android standby depends on the app process, device settings, registration and the running relay. There is no public push service. Do not distribute the lab database, private credentials, logs or local SDK settings with the source.
