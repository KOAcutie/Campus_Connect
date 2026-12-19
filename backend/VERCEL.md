# CampusConnect production web backend

The [production dashboard](https://campusconnect-three-neon.vercel.app/) and [health endpoint](https://campusconnect-three-neon.vercel.app/api/health) went live on 19 December 2026. The standalone project uses Node 24, the Tokyo function region and a production-only Turso connection. GitHub pushes do not update this deployment.

The CLI deployment used a clean staging folder containing only the contents of backend/app, backend/src, package.json, package-lock.json, next.config.mjs and tsconfig.json. Treat that folder as the project root. Recreate it from current source for each release. Do not upload the workspace, local data or credentials.

This configuration covers the Next.js dashboard and HTTP API. The Windows launcher and Android USB lab continue to use local SQLite. No lab data is copied to the hosted database. No cloud credentials belong in Git.

## Before connecting GitHub

Keep the repository disconnected from Vercel until a deployment is wanted. Importing the repository or pushing to a connected branch can start a build. The hosted storage adapter is on main.

| Setting | Value |
| --- | --- |
| Root directory | Staging root for CLI releases, `backend` for a future repository integration |
| Framework | Next.js |
| Node.js | 24.x |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | Next.js default |

## Storage and first administrator

1. When ready, provision a separate Turso libSQL database for each environment. Keep preview data separate from production. Set the three server-only variables in [.env.example](.env.example) in each environment. Use a database-scoped token with read and write access. Never use a NEXT_PUBLIC_ prefix.
2. In a private terminal in `backend`, use the same target database variables for initial setup. An ignored `.env.bootstrap` file can hold these values and a unique `CAMPUS_BOOTSTRAP_PASSWORD` of 12 to 128 characters. Ensure `CAMPUS_STORAGE=turso` is present. The example domain and address are placeholders.
3. Once authorized to initialize the database, run `node --env-file=.env.bootstrap scripts/bootstrap.ts admin@example.org "Campus Admin" 9001` once. This creates the schema and inserts the first administrator into an empty database. Keep the bootstrap password out of Vercel and remove the temporary file after securely saving the login. Never seed the hosted database with the mobile lab script.
4. Vercel mode requires Turso credentials. An unavailable database or missing users table makes the health check fail. Ordinary API requests do not run migrations. Keep the launcher shell free of hosted credentials and CAMPUS_STORAGE overrides.

## Voice and access boundaries

Asterisk still handles SIP, RTP and RTCP separately. Hosted mode disables WSL provisioning, USB routing, queue polling and local CSV import. Voice setup returns HTTP 503 and the queue reports offline. Keep the existing USB setup for the live demo. Moving calls online would require a reachable PBX and a separate authenticated provisioning integration. The Android app has not been redirected to a public API.

Leave CAMPUS_PBX_TOKEN unset unless enabling POST /api/pbx/calls from a trusted external importer over HTTPS. Use a new random secret of at least 32 bytes if enabling it. Avoid importing real call data until user extensions match. Hosted login allows 15 attempts per minute and student registration allows five per hour per client IP. Turso stores the shared counters in auth_limits. Keep previews isolated from production credentials.

## Verification

On the configured Windows PC, run this read-only check from the backend directory. It uses the private database configuration for that process only. It verifies the five application tables, the health endpoint and anonymous access denial, then reports whether an administrator exists.

```powershell
node --env-file=data/hosted/.env.turso scripts/check-hosted.ts
```

Keep the private contents of `data/hosted` out of source control, archives and screenshots. The initial administrator credentials in `admin.json` are for the dashboard only. Save the password in a password manager and change it after sign-in. Only the server-side database variables belong in Vercel. The local USB launcher continues using SQLite.

From a clean local shell in backend run `npm ci`, `npm run check`, `npm test` and `npm run build`. The tests use a temporary SQLite file and a mocked HTTPS response. No cloud account is required. After an authorized deployment, verify GET /api/health returns HTTP 200 with {"ok":1}, sign in as the first admin, create a test ticket and verify it persists after a fresh session. Check that unauthenticated GET /api/me returns 401.

See [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) and [Turso TypeScript clients](https://docs.turso.tech/sdk/ts/reference).
