# CampusConnect local deployment

## Daily startup

1. Use the configured Windows PC, one authorized USB phone and the dedicated CampusConnect WSL distribution. Connect the cable and enable USB tethering. Keep the phone on a trusted connection.
2. Double-click **Start CampusConnect.bat** as your usual Windows user. The launcher starts the local production API and database connection, starts the configured PBX if needed and checks for the phone. Leave unrelated services on other ports. Port 3000 is reserved for this project's API and port 3177 for the local controller.
3. Check the USB address pair in the [control panel](http://127.0.0.1:3177/). Windows asks for elevation for a separate temporary firewall helper. It limits the Node.js rule to that adapter, local address, phone address and UDP ports 15060, 15062 and 15063. The API and relay run as the original user. If you decline, choose **Retry firewall** when ready.
4. Open CampusConnect and sign in. Allow microphone access and enable background calls from Profile if you want locked-screen alerts. Open Windows Linphone on extension 2001. If WSL has a new address, update the PC softphone domain and proxy to the guest IPv4 shown next to Asterisk. Use UDP 5060.
5. Check for **Ready for a live test**. This confirms service and registration checks, including Android permissions. To check actual audio, call 6001 and then 2001. Open the [admin dashboard](http://127.0.0.1:3000/) for tickets and call records.

## First installation

Use [SETUP.md](SETUP.md) for prerequisites, the dedicated Asterisk configuration, desktop softphone and Android installation. For launcher mode skip the manual relay, firewall, ADB forwarding and npm start commands. With Node 24.15+ in the backend directory run the following once on a clean installation.

```powershell
npm.cmd ci
node scripts/mobile-lab.ts
npm.cmd run build
```

Use the existing mobile database on a configured PC. After a source update stop the managed API before rebuilding. Install the matching Android APK. The launcher uses backend/data/mobile.sqlite and reads the local Asterisk call log. It does not install Windows features, replace existing Asterisk configuration, create public hosting or synchronize secrets externally.

## Controls and recovery

- **Start** checks services and starts missing components. Starting an already active session does not extend its deadline. After the relay expires, press Start to begin another hour with a new Windows approval.
- **Restart** stops and restarts managed components. It preserves the existing deadline during the current hour. Expect a fresh Windows prompt for the replacement relay.
- **Stop** stops the managed services and leaves the control panel available. **Stop CampusConnect.bat** also closes the controller. Closing browser tabs alone does not stop the server. End active calls first.
- The launcher preserves a pre-existing Asterisk instance and pre-existing matching API tunnel. A conflicting tunnel or API is left untouched. If a previous manual API is still running, stop it from its own terminal. A failed Windows elevation or a disabled firewall helper leaves the voice route unavailable.
- The controller samples service health about every 15 seconds. When USB changes it checks for a unique matching private subnet on a tethering adapter. Reconnecting the same phone can require a new Windows approval. Address changes or a replacement relay give Android a new route identifier. The phone retries a failed registration at roughly 15-second intervals and checks a healthy route about once a minute while visible or in standby. These checks pause during active calls. A manual disconnect stays disconnected until you reconnect or start a new signed-in session.
- The one-hour limit applies to the voice relay and firewall rule. The local API can remain running afterward. The helper removes its rule on relay exit. If Windows forcibly closes the helper, follow the named-rule cleanup instructions in [SETUP.md](SETUP.md).
- The launcher cannot recover a force-stopped phone app, repair device permissions, keep an active call through cable removal or change an existing Windows softphone account. Reopen Android and check Profile after an app update.

## Diagnostics

From the project root use `node lab/manager.mjs status` for the current report, `node --test lab/network.test.mjs` for address and mapping checks and `.\android\check-standby.ps1` for foreground standby details. The launcher uses a separate local Node.js control process so that the API can be restarted even when its dashboard is offline. No server controls are exposed through the mobile API.
