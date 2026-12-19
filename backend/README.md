# CampusConnect API

Next.js App Router and TypeScript with local SQLite or [hosted Turso storage on Vercel](VERCEL.md). Use Node 24.15+ and npm. Run commands in the backend folder. No Docker service is needed for this API.

## Local setup on Windows

```powershell
npm.cmd ci
$pw = Read-Host 'First admin password (12 to 128 characters)' -AsSecureString
try {
  $env:CAMPUS_BOOTSTRAP_PASSWORD = [System.Net.NetworkCredential]::new('', $pw).Password
  npm.cmd run bootstrap -- admin@example.org "Desk Admin" 9001
} finally {
  Remove-Item Env:CAMPUS_BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
  $pw.Dispose()
}
npm.cmd run dev
```

Choose your own email. Bootstrap only works on an empty user table. Start a second PowerShell window to check the server.

```powershell
$base = 'http://127.0.0.1:3000/api'
Invoke-RestMethod "$base/health"
$pw = Read-Host 'Admin password' -AsSecureString
try {
  $session = Invoke-RestMethod "$base/login" -Method Post -ContentType application/json -Body (@{
    email='admin@example.org'
    password=[System.Net.NetworkCredential]::new('', $pw).Password
  } | ConvertTo-Json)
} finally { $pw.Dispose() }
$headers = @{ Authorization = "Bearer $($session.token)" }
Invoke-RestMethod "$base/me" -Headers $headers
```

The default database is data/campus.sqlite. Set CAMPUS_DB in the shell before both bootstrap and server startup to use a different file. Use persistent storage and protect the database and its WAL files. Use npm.cmd test for isolated API tests, npm.cmd run check for type checking, npm.cmd run build and npm.cmd start for a local production build.

## HTTP contract

The local dashboard at http://127.0.0.1:3000/ accepts administrator accounts. For the existing USB lab, use the admin entry in data/mobile-credentials.json. Keep the file private. Tickets supports assignment, reassignment, resolution and reopening. People lists extensions and creates agent accounts. Availability reflects the agent's manual setting on Android. Creating an agent does not add it to the static Asterisk queue. Direct messages show only the signed-in admin's conversations. The call log includes lab test traffic.

Prefix every path with /api. Send JSON objects with Content-Type application/json, up to 32 KiB. Successful requests return HTTP 200. Errors return an error string and sometimes fields. Timestamps and session expiry are Unix milliseconds. Extensions are four-digit strings starting with 1–9. User IDs are integers.

| Method and path | Who | Input or behavior |
| --- | --- | --- |
| GET /health | Public | Database probe |
| GET /queue | Signed in | Current help desk waiting count, ready count and queue member states from Asterisk. Returns offline=true if unavailable. Counts are independent of the manual directory availability setting. |
| POST /register | Public after admin setup | name, email and password. Creates a student with a unique extension in 1002–1999 and starts a session. Role and extension overrides are rejected. |
| GET /voice | Signed in | Provisions the caller's extension in the dedicated WSL lab and returns server, extension and password for the client. No account selector. Never log this response. |
| POST /login | Public | email, password. Returns token, expires and user. Send Authorization Bearer token for subsequent requests. Sessions last 12 hours. |
| GET /me, POST /logout | Signed in | Current profile or revoke the current token |
| GET /users, POST /users | Admin | List accounts or create one with name, email, password, extension and role (student, agent or admin). Use 1001 and 2001 for the first student and agent. |
| GET /contacts | Signed in | Directory excluding self. Students see staff only. |
| PATCH /availability | Agent | available (boolean). Read as 0 or 1. This is manual availability, independent of SIP registration. |
| POST /tickets | Student | subject, description |
| GET /tickets | Signed in | Students see their own tickets. Staff see all. |
| PATCH /tickets | Signed in | Send id and agentId to assign. Agents can claim open tickets. Admins can reassign. Assignee or admin sends id and status "resolved" to close. The owning student or admin sends id and status "open" to reopen a resolved ticket and clear the assignment. |
| POST /messages | Signed in | recipientId, body. Students can message staff only. |
| GET /messages?peer=2&after=0 | Signed in | Up to 100 messages in order. Poll using the last message ID as after. Add wait=1 to wait for new messages for up to 10 seconds. |
| GET /inbox | Signed in | Latest message per conversation, newest first. |
| GET /calls | Signed in | Own extension history. Admins see all records. |
| GET /analytics | Admin | Ticket status, agent availability and call outcomes with duration totals |
| POST /pbx/calls | Server integration only | Uses a separate bearer token. Requires CAMPUS_PBX_TOKEN of at least 32 characters in the server environment. Disabled by default. |

### PBX adapter contract

Send one final record per call using a stable pbxId. Repeating the same ID returns inserted=false. Caller and callee must match stored extensions for personal history. Example payload for an integration test follows.

```json
{"pbxId":"example-1","caller":"1001","callee":"2001","startedAt":1797566400000,"outcome":"answered","durationSec":42,"codec":"opus"}
```

Supported outcomes are answered, missed, busy and failed. Codec is optional. Keep the PBX secret on the server. The optional adapter accepts pushed records. The USB lab can read records directly from WSL without this token. The API does not carry audio.

For the mobile lab, use the startup settings in ../android/README.md. CAMPUS_VOICE_SERVER enables the dedicated WSL helper installed by pbx/setup.sh. It accepts a four-digit extension starting with 1, 2 or 9. Use a single trusted database for this PBX. CAMPUS_CDR_SYNC=1 imports the lab CSV on authenticated history and analytics reads, coalescing simultaneous requests. Saved history remains accessible if the PBX goes offline.

The scripts bind to localhost. This lab has no student email verification. Before public deployment, add verification, HTTPS, login and signup rate limits, restricted PBX ingress, and operational logging and backups. Avoid exposing the development server to the internet.
