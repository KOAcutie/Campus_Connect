# CampusConnect local voice lab

This project uses a dedicated Ubuntu 24.04 WSL 2 distribution named CampusConnect. The Windows host reaches it using its private WSL address. The lab uses unencrypted SIP over UDP 5060 and RTP/RTCP over UDP 12000–12039. Keep it isolated. No Windows firewall or router forwarding rules are required for the Windows-only test. A physical phone on Wi-Fi needs a separate reachable network path. Do not publish this lab on the internet.

## Start and inspect

Run from the repository root in PowerShell. Configuration is already installed on the development PC. If the uptime command succeeds, skip starting another copy.

```powershell
wsl -d CampusConnect -- asterisk -rx "core show uptime"
wsl -d CampusConnect -u root -- bash pbx/start.sh
```

Keep the start terminal open. Use another terminal for tests.

```powershell
wsl -d CampusConnect -- hostname -I
wsl -d CampusConnect -- asterisk -rx "pjsip show endpoints"
wsl -d CampusConnect -- asterisk -rx "queue show helpdesk"
wsl -d CampusConnect -- asterisk -rx "pjsip show contacts"
```

On a new machine, use a fresh Ubuntu 24.04 WSL 2 instance named CampusConnect. The original machine used the official Ubuntu Base amd64 tarball verified against Ubuntu's SHA256SUMS and imported with wsl --import. Run setup only on a dedicated lab instance. It installs Asterisk if missing, backs up the stock config once under /root/asterisk-original and replaces lab configuration. For configuration changes, stop the lab first and then restart it.

```powershell
wsl -d CampusConnect -- asterisk -rx "core stop gracefully"
# Wait for shutdown before applying changes
wsl -d CampusConnect -u root -- bash pbx/setup.sh
wsl -d CampusConnect -u root -- bash pbx/start.sh
```

## Automated call tests

Run before signing in with Linphone. These tests use the single registrations on 1001 and 2001, then unregister. The script checks for occupied test extensions before starting. The tests generate real call records and need Node 24 on Windows.

```powershell
node pbx/smoke.mjs
node pbx/smoke.mjs --queue
wsl -d CampusConnect -- tail -3 /var/log/asterisk/cdr-custom/campus.csv
```

The Node clients authenticate, exchange SIP INVITE, answer, ACK and BYE, and send distinct synthetic G.711 PCMU streams for eight seconds. Each client checks the opposite payload and counts incoming RTCP sender or receiver reports. This checks the media path. The call through 6000 tests routing to a free agent. A busy queue and Opus audio still need testing.

## Local blind transfer test

Run `node pbx/smoke.mjs --transfer` from the project root after the lab account 1002 has been provisioned. This uses 1002 and 2002 and refuses to run when either is already registered. It does not call the Windows softphone. The second simulated phone sends a SIP REFER to transfer the first phone to 6001. The test checks the 202 response and detects the caller's own G.711 payload returning after the transfer. It adds test records to the lab history.

### Transfer to a live Windows agent

Arrange for the operator of 2001 to answer. With the lab idle and 1002 and 2002 unoccupied, run `node pbx/smoke.mjs --transfer-to-windows`. The simulated student calls 2002. After eight seconds the simulated agent transfers the call to 2001. Answer on Windows and wait for automatic hang-up. Listen for a quiet intermittent test tone. The script checks the shared bridge, departure of 2002, and growth of received and sent RTP counts on 2001. It does not record the microphone. The Android transfer controls require a separate agent test.

## Windows Linphone

Use a third-party SIP account. Domain and proxy are the current WSL IPv4 address on UDP 5060. Use 2001 as username and authentication ID. Retrieve the generated password privately using the command below. Do not include it in screenshots or project submissions.

```powershell
wsl -d CampusConnect -u root -- cat /root/campus/2001
```

Use the same procedure for student 1001 or second agent 2002. Call 6001 for echo, 6000 for the agents, or an extension for direct calls. Enable PCMU, PCMA or Opus. The SIP passwords are separate from the application login.

## Android Wi-Fi lab

The WSL guest address is normally reachable from Windows only. For a single Android phone on a trusted private IPv4 LAN, use the Windows relay. Verify the current IP of each device before starting. Keep the PC awake. Do not use a guest network that isolates clients.

Run `node pbx/smoke.mjs --relay` before connecting real accounts. This checks the relay on loopback using 1001 and 2002. It requires both extensions to be free. Stop the test before starting the Wi-Fi relay.

Run `node pbx/relay.mjs <Windows-Wi-Fi-IP> <Android-Wi-Fi-IP>` from Windows PowerShell, replacing both placeholders. Allow inbound UDP to the Windows Wi-Fi address on 15060, 15062 and 15063 only from the phone address for this test. The relay ends after an hour or Ctrl+C. It handles one audio call at a time, with separate RTP and RTCP ports. Avoid ICE, STUN, video and additional accounts on the test connection. Use only on a trusted lab network since the relay carries cleartext audio.

In Linphone select third-party SIP accounts. Use 2001 on Windows with the WSL host and UDP 5060. Use 1001 on Android with the Windows Wi-Fi address and UDP 15060. If the app separates the server and domain fields, specify the Windows Wi-Fi IP as domain and sip:WINDOWS-IP:15060;transport=udp as the SIP server. Read the generated 1001 password privately with `wsl -d CampusConnect -u root -- cat /root/campus/1001`. Check both contacts in Asterisk. Try echo on 6001 first, then call 2001, hang up and call back to 1001. Verify both directions by exchanging different spoken phrases.

## Manual backend sync

Use a dedicated lab database. The importer replays all rows including automated tests. Start the backend from the project root with a fresh token in the shell. The same shell runs the importer when the server is ready.

```powershell
$env:CAMPUS_PBX_TOKEN = node -p "require('crypto').randomBytes(32).toString('hex')"
$env:CAMPUS_DB = Join-Path $PWD 'backend/data/lab.sqlite'
$api = Start-Process -FilePath 'npm.cmd' -ArgumentList 'run','dev' -WorkingDirectory "$PWD\backend" -WindowStyle Hidden -PassThru
# Wait for the API to be available on port 3000
Invoke-RestMethod http://127.0.0.1:3000/api/health
node pbx/sync.mjs
```

For a foreground server instead, use two shells with the same private token. The importer uses the local API on port 3000 and the WSL service account to read the CSV. The unique call ID prevents duplicate imports. Queue records currently retain destination 6000, so personal history for the answering agent needs an additional mapping. No automatic scheduler is installed.

## Android to Windows transfer

Use the private USB lab with Android signed in as agent 2002 and Windows Linphone registered as 2001. Leave 1002 free. When both testers are ready and the PBX is idle, run `node pbx/smoke.mjs --android-agent` from the project root. This places a real call and creates call history.

Answer on Android, select 2001 under Transfer call and confirm. Answer on Windows and listen for a pulsing tone until the automatic hang-up. The script checks that 1002 and 2001 share a bridge after 2002 leaves, measures RTP growth in both directions for seven seconds and prints the caller’s RTCP count. Repeat with a human caller to verify speech intelligibility.
