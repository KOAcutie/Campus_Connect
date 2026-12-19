import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { handle, limitAuth } from "../src/api.ts";
import { importCalls, parseQueue } from "../src/voice.ts";
import { createUser } from "../src/accounts.ts";
import { closeDatabase, database } from "../src/db.ts";

test("help desk workflows and access boundaries", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "campus-test-"));
  if(process.env.VERCEL || process.env.CAMPUS_STORAGE==="turso")throw Error("Local database required");
  process.env.CAMPUS_DB = join(dir, "test.sqlite");
  delete process.env.CAMPUS_VOICE_SERVER;
  delete process.env.CAMPUS_USB_MANAGED;
  delete process.env.CAMPUS_CDR_SYNC;
  const pbx = (process.env.CAMPUS_PBX_TOKEN = randomBytes(32).toString("hex"));
  t.after(() => {
    closeDatabase();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  async function api(
    path: string,
    token = "",
    body?: unknown,
    status = 200,
    method = body ? "POST" : "GET",
  ) {
    const res = await handle(
      new Request("http://localhost/api/" + path, {
        method,
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
    const data = await res.json();
    assert.equal(res.status, status, path + " " + (data.error ?? ""));
    return data;
  }
  const password = randomBytes(20).toString("hex");
  await api("queue", "", undefined, 401);
  const queue = parseQueue(
    "helpdesk has 1 call (max unlimited)\n PJSIP/2001 (\\u001b) (\x1b[1;32mNot in use\x1b[0m)\n PJSIP/2002 (In use)\n PJSIP/2003 (paused) (Not in use)\n PJSIP/2004 (Unavailable)",
  );
  assert.equal(queue.waiting, 1);
  assert.equal(queue.ready, 1);
  assert.deepEqual(
    queue.agents.map((a) => a.status),
    ["ready", "busy", "paused", "offline"],
  );
  const admin = {
    name: "Admin",
    email: "admin@example.org",
    role: "admin",
    password,
    extension: "9001",
  };
  await createUser(admin, true);
  await assert.rejects(
    createUser(
      { ...admin, email: "extra@example.org", extension: "9002" },
      true,
    ),
  );
  await api("users", "", undefined, 401);
  await api(
    "login",
    "",
    { email: admin.email, password: "incorrect-value" },
    401,
  );
  const login = (email: string) => api("login", "", { email, password });
  const root = (await login(admin.email)).token;
  async function add(role: string, extension: string) {
    const email = extension + "@example.org";
    const row = await api("users", root, {
      name: role,
      email,
      password,
      extension,
      role,
    });
    assert.ok(!("password" in row));
    return login(email);
  }
  const a = await add("agent", "2001"),
    b = await add("agent", "2002"),
    student = await add("student", "1001"),
    other = await add("student", "1002");
  await api("users", student.token, admin, 403);
  const signup = { name: "Fresh", email: "fresh@example.org", password };
  await api("register", "", { ...signup, role: "admin" }, 400);
  await api("register", "", { ...signup, extension: "1001" }, 400);
  const [one, two] = await Promise.all([
    api("register", "", signup),
    api("register", "", { ...signup, email: "second@example.org" }),
  ]);
  assert.deepEqual([one.user.extension, two.user.extension].sort(), [
    "1003",
    "1004",
  ]);
  assert.equal(one.user.role, "student");
  assert.equal((await api("me", one.token)).email, signup.email);
  await api("voice", "", undefined, 401);
  await api("voice/route", "", undefined, 401);
  assert.deepEqual(await api("voice/route",student.token),{server:"",revision:"manual"});
  process.env.CAMPUS_VOICE_SERVER="10.1.2.3:15060";
  assert.deepEqual(await api("voice/route",student.token),{server:"10.1.2.3:15060",revision:"manual"});
  delete process.env.CAMPUS_VOICE_SERVER;
  await api("voice", one.token, undefined, 503);
  await api("register", "", signup, 409);
  await api("users", root, admin, 409);
  await api("analytics", a.token, undefined, 403);
  assert.equal((await api("contacts", student.token)).length, 3);
  await api("availability", a.token, { available: true }, 200, "PATCH");
  await api("tickets", student.token, { subject: " " }, 400);
  const { id } = await api("tickets", student.token, {
    subject: "Login",
    description: "Cannot sign in to library",
  });
  assert.equal((await api("tickets", other.token)).length, 0);
  await api("tickets", a.token, { id, agentId: a.user.id }, 200, "PATCH");
  await api("tickets", b.token, { id, agentId: b.user.id }, 409, "PATCH");
  await api("tickets", b.token, { id, status: "resolved" }, 409, "PATCH");
  await api("tickets", a.token, { id, status: "resolved" }, 200, "PATCH");
  assert.equal((await api("tickets", student.token))[0].agentName, "agent");
  await api("tickets", other.token, { id, status: "open" }, 409, "PATCH");
  await api("tickets", student.token, { id, status: "open" }, 200, "PATCH");
  await api("tickets", root, { id, agentId: b.user.id }, 200, "PATCH");
  await api("tickets", b.token, { id, status: "resolved" }, 200, "PATCH");
  const waiting = api("messages?peer=" + student.user.id + "&wait=1", a.token);
  await api("messages", student.token, {
    recipientId: a.user.id,
    body: "Thanks!",
  });
  assert.equal(
    (await api("messages?peer=" + student.user.id, a.token))[0].body,
    "Thanks!",
  );
  assert.deepEqual(await api("messages?peer=" + student.user.id, b.token), []);
  assert.equal((await waiting)[0].body, "Thanks!");
  assert.equal((await api("inbox", a.token))[0].peer, student.user.id);
  assert.deepEqual(await api("inbox", b.token), []);
  await api(
    "messages",
    student.token,
    { recipientId: other.user.id, body: "Hey" },
    403,
  );
  const call = {
    pbxId: "test-1",
    caller: "1001",
    callee: "2001",
    outcome: "answered",
    startedAt: Date.now(),
    durationSec: 42,
    codec: "opus",
  };
  await api("pbx/calls", root, call, 403);
  assert.equal((await api("pbx/calls", pbx, call)).inserted, true);
  assert.equal((await api("pbx/calls", pbx, call)).inserted, false);
  assert.equal((await api("calls", student.token)).length, 1);
  assert.equal((await api("calls", other.token)).length, 0);
  const report = await api("analytics", root);
  assert.equal(report.calls[0].seconds, 42);
  assert.equal(report.agents.available, 1);
  assert.equal(report.tickets[0].status, "resolved");
  await api("logout", student.token, undefined, 200, "POST");
  await api("me", student.token, undefined, 401);
  const csv =
    '"1797578231.22","1001","2001","1797578231.439852","33","ANSWERED","ulaw"';
  assert.equal(await importCalls(csv), 1);
  assert.equal(await importCalls(csv), 0);
  assert.equal((await api("calls", a.token)).length, 2);
  const spare=await add("student","1555");
  const sibling=await login("1555@example.org");
  const edit={name:"New name",email:"new@example.org",currentPassword:password};
  await api("me","",edit,401,"PATCH");
  await api("me",spare.token,{...edit,role:"admin"},400,"PATCH");
  await api("me",spare.token,{...edit,currentPassword:"incorrect-value"},403,"PATCH");
  await api("me",spare.token,{...edit,email:admin.email},409,"PATCH");
  const updated=await api("me",spare.token,edit,200,"PATCH");
  assert.equal(updated.name,edit.name);
  assert.equal(updated.extension,"1555");
  assert.ok(!("password" in updated));
  const newPassword=randomBytes(18).toString("hex");
  await api("me/password",spare.token,{currentPassword:password,newPassword:password},400,"PATCH");
  await api("me/password",spare.token,{currentPassword:password,newPassword},200,"PATCH");
  await api("me",sibling.token,undefined,401);
  await api("login","",{email:edit.email,password},401);
  await api("login","",{email:edit.email,password:newPassword});
  assert.deepEqual(await api("updates",spare.token),{messages:0,tickets:0});
  await api("messages",root,{recipientId:updated.id,body:"Sample"});
  await api("tickets",spare.token,{subject:"Sample",description:"Test"});
  const updates=await api("updates",spare.token);
  assert.ok(updates.messages>0 && updates.tickets>0);
  await (await database()).prepare("UPDATE sessions SET expires=0").run();
  await api("me", root, undefined, 401);
  const attempts = await Promise.allSettled(Array.from({length: 6}, () =>
    limitAuth("POST register", "192.0.2.1", 1000)));
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 5);
  await assert.rejects(limitAuth("POST register", "192.0.2.1", 2000), {status:429});
  await limitAuth("POST login", "192.0.2.1", 2000);
  await limitAuth("POST register", "192.0.2.2", 2000);
  await limitAuth("POST register", "192.0.2.1", 3600000);
});
