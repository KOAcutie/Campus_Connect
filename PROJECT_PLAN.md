# CampusConnect

CampusConnect is an individual IT help desk voice project. See the [system diagram](docs/architecture.svg), [installation guide](docs/SETUP.md), [demo guide](docs/demo.html) and [verification log](docs/TESTS.md).

## Selected scope

- English mobile application with the Signal design, cream and dark themes, recent calls, a contact directory and an expandable numeric dial pad.
- Next.js, TypeScript and CSS for the web interface. SQLite runs on the server.
- Email and password sign-in for students, IT agents and administrators.
- Local deployment over USB tethering with a dedicated WSL 2 guest.
- Support tickets, text messaging, a waiting queue, call transfer, administrator analytics and traditional SIP softphone interoperability.

## Local architecture

The native Android app uses Kotlin, Jetpack Compose and the Linphone Android SDK. Asterisk uses PJSIP. Next.js serves the API and administrative interface.

| Component | Responsibility |
| --- | --- |
| Next.js and SQLite | Authenticate users, enforce roles, map users to extensions, store tickets, messages and call records |
| Asterisk with PJSIP | Register endpoints, route calls, handle the help desk queue and transfer calls |
| Android client | Handle SIP over UDP, RTP audio, RTCP feedback and incoming call notifications |
| Traditional SIP client | Verify interoperability with a separately provisioned extension |
| Network services | Relay one phone's SIP and media traffic over USB and tunnel the local API over ADB |

The user can enable standby in Profile. A foreground service keeps the local SIP client available. Delivery after process termination is outside the local deployment.

Keep email passwords separate from SIP credentials. Keep PBX management access on the server. Use a persistent server disk for SQLite.

## Demonstration and acceptance tests

1. Register student 1001 and agent 2001. Place a call, verify ringing, answer, exchange an unpredictable phrase in each direction and hang up. Reverse the call and verify either side can end it.
2. Explain SIP signaling, the negotiated codec, RTP packet counts in both directions and RTCP feedback. Show how the report relates to measured loss or jitter.
3. Test Android standby with the phone locked over USB. Record the network and endpoint pair for each result.
4. Call the help desk while the agent is busy. Verify queue behavior, answer when available, then transfer to a second agent and verify two-way audio after transfer.
5. Exchange messages, create and resolve a ticket, verify role restrictions and reconcile the admin call counts against completed test calls. Check both themes on a phone.

## Submission

Deliver the working application, source and configuration templates, architecture or call flow diagram, brief technical documentation, screenshots, and installation and user guides. Perform the live demonstration on two endpoints.

## Open items

The physical endpoints are one Android 16 phone and Windows Linphone. See the verification log for outstanding tests and screenshot requirements.

## Backend progress

The [local API](backend/README.md) supports accounts, tickets, direct messages, directory, availability, call record ingestion and analytics. The API workflow test and production build passed. A local HTTP smoke test verified administrator login and profile lookup using a temporary database.

The [Asterisk lab](pbx/README.md) runs in a dedicated Ubuntu WSL 2 distribution. On 2026-12-18, two software clients verified direct and queued SIP calls, two-way synthetic PCMU traffic, RTCP reception and clean hangup. Manual sync imported three call records into a temporary Next.js database and skipped all three on replay.

The Android lab test registered a student at 1002, established SIP registration automatically, restored the encrypted session on activity restart and signed out. The repeat test confirmed removal of the SIP contact. History requests imported nine lab records for 1001 without duplicates. The transfer scripts subsequently used 1002 as a simulated caller.

## Physical test and Android development

On 18 December the phone received an echo call after ten minutes of locked USB standby. In a separate transfer test, simulated agent 2002 handed simulated caller 1002 to Windows extension 2001. Asterisk confirmed the shared bridge and increasing RTP counts. See the [verification log](docs/TESTS.md) for measurements and [demo guide](docs/demo.html) for screenshots.

The Android build includes opt-in foreground service standby for the local PBX, a stop action and a read-only [USB diagnostic](android/check-standby.ps1). The local build has no Firebase dependency. Follow the [locked-screen test](android/README.md#receive-a-local-call-with-the-screen-locked) separately from the foreground speech test.

The local queue endpoint and dashboard show Asterisk agent readiness and waiting counts. A SIP REFER test with lab endpoints 1002 and 2002 successfully transferred to echo extension 6001 and received 159 matching audio packets after transfer. On 19 December 2026 Android agent 2002 successfully transferred simulated caller 1002 to Windows 2001. A three-person speech test remains open. See the [verification log](docs/TESTS.md).

The current deployment stays local. Android supports live foreground chats, inbox previews, ticket filters, agent availability and ticket reopening. A USB integration test exercised message delivery, ticket assignment, resolution and reopening on Android against an isolated database. The Next.js dashboard serves the administrator at the local server root. Call notifications depend on permission and a live SIP client. The Android 16 locked-screen echo test is documented below.

On 2026-12-18 the standalone Linphone clients completed a call between Android 16 (1001) and Windows (2001) via USB tethering. The first call lacked Android microphone permission. After permission was granted, Asterisk recorded 12 seconds of answered time using G.711 μ-law. One live sample showed 341 and 379 received RTP packets respectively, with no loss reported. The tester confirmed clear speech in both directions.

The [CampusConnect Android app](android/README.md) reached the API health endpoint via adb reverse. The local student account retrieved contacts, tickets and call records.

After the Compose crash fix, the foreground app completed two answered calls on 2026-12-18 using USB tethering and G.711 μ-law. Asterisk logged 33 seconds of answered time from 1001 to 2001 and 4 seconds from 2001 to 1001. During the outgoing call, received RTP counts rose from 567 to 1,203 on 1001 and from 586 to 1,222 on 2001. Both samples reported zero loss. The reverse call ended before a media sample was collected. Encrypted media and remote deployment remain pending.

On 2026-12-18 at 20:30 local time, the corrected Android build received a local Asterisk echo call on 1001 with the keyguard showing and the phone dozing. Android posted the incoming call notification separately from the ongoing standby notification. Asterisk reported Ringing, then Up in Echo. A G.711 μ-law sample showed 40 packets received and 40 sent, with zero reported loss. The tester confirmed hearing their own voice clearly through the echo service. After the call, the incoming alert was gone and standby and SIP registration were still active. Answering without unlocking and extended idle operation remain unverified.
