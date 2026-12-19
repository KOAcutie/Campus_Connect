import { closeDatabase } from "../src/db.ts";
import { handle } from "../src/api.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { database, initializeSchema } from "../src/db.ts";
import { voiceRoute, queueStatus, syncHistory, voice } from "../src/voice.ts";
test("Vercel refuses local storage and skips WSL even with lab settings", async () => {
  process.env.VERCEL = "1";
  process.env.CAMPUS_VOICE_SERVER = "localhost";
  process.env.CAMPUS_CDR_SYNC = "1";
  delete process.env.TURSO_AUTH_TOKEN;
  await assert.rejects(database(), /Hosted storage/);
  process.env.TURSO_DATABASE_URL = "file:local.sqlite";
  process.env.TURSO_AUTH_TOKEN = "dummy";
  await assert.rejects(initializeSchema(), /Hosted storage/);
  assert.equal(voiceRoute().server, "");
  assert.deepEqual(await queueStatus(), { offline: true });
  await assert.rejects(voice({ role: "agent", id: 1, extension: "2001" }), {
    status: 503,
  });
  await syncHistory();
});

test("hosted health check uses authenticated HTTPS without contacting Turso", async (t) => {
  process.env.VERCEL = "1";
  process.env.TURSO_DATABASE_URL = "libsql://example.turso.io";
  process.env.TURSO_AUTH_TOKEN = "dummy";
  const original = globalThis.fetch;
  let requested = false;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    assert.equal(new URL(request.url).origin, "https://example.turso.io");
    assert.equal(request.headers.get("authorization"), "Bearer dummy");
    const { requests } = await request.json();
    assert.match(requests[0].stmt.sql, /SELECT 1 AS ok/);
    requested = true;
    return Response.json({
      baton: null,
      results: [
        {
          type: "ok",
          response: {
            type: "execute",
            result: {
              cols: [{ name: "ok", decltype: null }],
              rows: [[{ type: "integer", value: "1" }]],
              affected_row_count: 0,
              last_insert_rowid: null,
            },
          },
        },
        { type: "ok", response: { type: "close" } },
      ],
    });
  };
  t.after(() => {
    globalThis.fetch = original;
    closeDatabase();
  });
  const response = await handle(new Request("http://localhost/api/health"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: 1 });
  assert.ok(requested);
});
