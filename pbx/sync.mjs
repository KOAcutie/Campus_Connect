// Replay lab records to the local Next.js API. Replays use the same PBX IDs.
import { execFileSync } from "node:child_process";
const token = process.env.CAMPUS_PBX_TOKEN;
if (!token || token.length < 32)
  throw Error("Set CAMPUS_PBX_TOKEN for both the API and sync process.");
const csv = execFileSync(
  "wsl.exe",
  [
    "-d",
    "CampusConnect",
    "-u",
    "asterisk",
    "--exec",
    "cat",
    "/var/log/asterisk/cdr-custom/campus.csv",
  ],
  { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
);
let added = 0,
  duplicates = 0,
  ignored = 0;
const outcomes = {
  ANSWERED: "answered",
  "NO ANSWER": "missed",
  BUSY: "busy",
  CONGESTION: "failed",
  FAILED: "failed",
};
for (const line of csv.split(/\r?\n/)) {
  if (!line) continue;
  const match =
    /^"([0-9.]+)","(\d{4})","(\d{4})","(\d+(?:\.\d+)?)","(\d+)","([A-Z ]+)","([a-zA-Z0-9_-]*)"$/.exec(
      line,
    );
  if (!match || !outcomes[match[6]]) {
    ignored++;
    continue;
  }
  const [, pbxId, caller, callee, start, duration, disposition, codec] = match;
  const response = await fetch("http://127.0.0.1:3000/api/pbx/calls", {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      pbxId,
      caller,
      callee,
      startedAt: Math.floor(Number(start) * 1000),
      durationSec: Number(duration),
      outcome: outcomes[disposition],
      codec: codec || undefined,
    }),
  });
  if (!response.ok) throw Error("Call import failed: HTTP " + response.status);
  if ((await response.json()).inserted) added++;
  else duplicates++;
}
console.log({ added, duplicates, ignored });
