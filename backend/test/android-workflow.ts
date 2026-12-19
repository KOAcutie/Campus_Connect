// Disposable USB integration test. Run with the debug and test APKs installed
// on a signed-out lab device. No live PBX or stored lab passwords used.
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { handle } from "../src/api.ts";
import { createUser } from "../src/accounts.ts";
import { closeDatabase } from "../src/db.ts";
const adb = (...args: string[]) =>
  execFileSync("adb", ["-d",...args], { encoding: "utf8" });
const isolated=process.argv.includes("--isolated");
const pkg=isolated?"edu.campus.connect.uitest":"edu.campus.connect";
const mapping = adb("reverse", "--list")
  .split(/\r?\n/)
  .find((line) => line.includes(" tcp:3000 "));
if (mapping && !mapping.endsWith(" tcp:3000"))
  throw Error("Unexpected mapping");
const folder = mkdtempSync(join(tmpdir(), "campus-android-"));
if(process.env.VERCEL || process.env.CAMPUS_STORAGE==="turso")throw Error("Local database required");
process.env.CAMPUS_DB = join(folder, "test.sqlite");
delete process.env.CAMPUS_VOICE_SERVER;
delete process.env.CAMPUS_CDR_SYNC;
delete process.env.CAMPUS_USB_MANAGED;
const server = createServer(async (req, res) => {
  const buffers: Buffer[] = [];
  for await (const chunk of req) buffers.push(chunk);
  const response = await handle(
    new Request("http://127.0.0.1" + req.url, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: buffers.length ? Buffer.concat(buffers) : undefined,
    }),
  );
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
});
let mapped = false;
try {
  const password = randomBytes(18).toString("hex");
  await createUser({role:"admin",name:"Lab",email:"admin@campus.test",extension:"9001",password});
  for (const role of ["agent", "student"]) {
    await createUser({
      role,
      name: role,
      email: "test-" + role + "@campus.test",
      password,
      extension: role === "agent" ? "2001" : "1001",
    });
  }
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("No TCP address");
  adb("reverse", "tcp:3000", "tcp:" + addr.port);
  mapped = true;
  execFileSync(
    "adb",
    [
      "-d",
      "shell",
      "run-as "+pkg+" sh -c 'mkdir -p files && cat > files/workflow-test.json'",
    ],
    { input: JSON.stringify({ password }) },
  );
  const child = spawn("adb", [
    "-d",
    "shell",
    "am",
    "instrument",
    "-w",
    "-e",
    "workflow",
    "1",
    pkg+".test/edu.campus.connect.CallScreenTest",
  ]);
  let log = "";
  child.stdout.on("data", (chunk) => {
    log += chunk;
  });
  await once(child, "close");
  console.log(log);
  if (!log.includes("PASS: Android live chat")) process.exitCode = 1;
} finally {
  if (mapped) {
    if (mapping) adb("reverse", "tcp:3000", "tcp:3000");
    else adb("reverse", "--remove", "tcp:3000");
  }
  server.close();
  server.closeAllConnections();
  closeDatabase();
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
}
