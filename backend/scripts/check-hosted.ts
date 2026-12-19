import assert from "node:assert/strict";
import { closeDatabase, database, hosted } from "../src/db.ts";
import { handle } from "../src/api.ts";

// Check the hosted schema without exposing credentials or writing test records.
if (!hosted()) throw Error("Set CAMPUS_STORAGE=turso before checking hosted storage");
try {
  const db = await database();
  const tables = await db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','sessions','messages','tickets','calls') ORDER BY name"
  ).all();
  assert.deepEqual(tables.map(row => row.name), ["calls", "messages", "sessions", "tickets", "users"]);
  const health = await handle(new Request("http://localhost/api/health"));
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {ok: 1});
  const me = await handle(new Request("http://localhost/api/me"));
  assert.equal(me.status, 401);
  const admin = await db.prepare("SELECT 1 AS ok FROM users WHERE role='admin' LIMIT 1").get();
  console.log("Hosted schema, health and anonymous access checks passed.");
  console.log(admin ? "Administrator configured." : "No administrator yet.");
} catch (error) {
  console.error("Hosted database verification failed.", error instanceof Error ? error.name : "Unknown error");
  process.exitCode = 1;
} finally {
  closeDatabase();
}
