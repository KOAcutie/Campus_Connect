import { hosted } from "./db.ts";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import { promisify } from "node:util";
import { ApiError, type User } from "./accounts.ts";
import { recordCall } from "./helpdesk.ts";

const execute = promisify(execFile);
export function voiceRoute() {
  if (hosted()) return { server: "", revision: "offline" };
  if (!process.env.CAMPUS_USB_MANAGED)
    return {
      server: process.env.CAMPUS_VOICE_SERVER || "",
      revision: "manual",
    };
  try {
    const { ip, revision, until } = JSON.parse(
      readFileSync("data/usb-route.json", "utf8"),
    );
    if (
      isIPv4(ip) &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) &&
      typeof revision === "string" &&
      Number.isFinite(until) &&
      until > Date.now()
    )
      return { server: ip + ":15060", revision };
  } catch {
    /* The supervisor removes this file while disconnected. */
  }
  return { server: "", revision: "" };
}
export function parseQueue(output: string) {
  const plain = output.replace(/\x1b\[[0-9;]*m/g, "");
  const waiting = plain.match(/^helpdesk has (\d+) calls?\b/m);
  if (!waiting) throw Error("Queue offline");
  const agents = plain.split(/\r?\n/).flatMap((line) => {
    const member = line.match(/^\s*PJSIP\/(2\d{3})\s/);
    if (!member) return [];
    const status = /\(paused/i.test(line)
      ? "paused"
      : line.includes("(Not in use)")
        ? "ready"
        : /\((In use|Ringing|Busy|On Hold|Ring\+Inuse)\)/i.test(line)
          ? "busy"
          : "offline";
    return [{ extension: member[1], status }];
  });
  return {
    waiting: Number(waiting[1]),
    agents,
    ready: agents.filter((a) => a.status === "ready").length,
  };
}
let snapshot: Promise<ReturnType<typeof parseQueue>> | undefined;
let validUntil = 0;
export async function queueStatus() {
  if (hosted()) return { offline: true };
  if (!process.env.CAMPUS_VOICE_SERVER && !process.env.CAMPUS_USB_MANAGED)
    return { offline: true };
  if (!snapshot || Date.now() > validUntil) {
    validUntil = Date.now() + 2500;
    snapshot = wsl(
      "asterisk",
      "/usr/sbin/asterisk",
      "-rx",
      "queue show helpdesk",
    ).then((r) => parseQueue(r.stdout));
  }
  try {
    return await snapshot;
  } catch {
    return { offline: true };
  }
}
function wsl(user: string, ...args: string[]) {
  return execute(
    "wsl.exe",
    ["-d", "CampusConnect", "-u", user, "--exec", ...args],
    { timeout: 12000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
  );
}

export async function voice(user: User) {
  const { server, revision } = voiceRoute();
  if (!server || !/^[129]\d{3}$/.test(user.extension))
    throw new ApiError(503, "Voice is unavailable");
  try {
    const { stdout } = await wsl(
      "root",
      "/usr/local/sbin/campus-provision",
      user.extension,
    );
    const password = stdout.trim();
    if (!/^[a-f0-9]{36}$/.test(password)) throw Error();
    return { server, revision, extension: user.extension, password };
  } catch {
    throw new ApiError(503, "Voice setup failed. Retry from Profile.");
  }
}

const outcomes = new Map([
  ["ANSWERED", "answered"],
  ["NO ANSWER", "missed"],
  ["BUSY", "busy"],
  ["CONGESTION", "failed"],
  ["FAILED", "failed"],
]);
export async function importCalls(csv: string) {
  let inserted = 0;
  for (const line of csv.split(/\r?\n/)) {
    const match =
      /^"([0-9.]+)","(\d{4})","(\d{4})","(\d+(?:\.\d+)?)","(\d+)","([A-Z ]+)","([a-zA-Z0-9_-]*)"$/.exec(
        line,
      );
    if (!match) continue;
    const [, pbxId, caller, callee, start, duration, disposition, codec] =
      match;
    const outcome = outcomes.get(disposition);
    if (!outcome) continue;
    if (
      (
        await recordCall({
          pbxId,
          caller,
          callee,
          startedAt: Math.floor(Number(start) * 1000),
          durationSec: Number(duration),
          outcome,
          codec: codec || undefined,
        })
      ).inserted
    )
      inserted++;
  }
  return inserted;
}
let sync: Promise<void> | undefined;
let last = 0;
export async function syncHistory() {
  if (hosted()) return;
  if (process.env.CAMPUS_CDR_SYNC !== "1" || Date.now() - last < 1500) return;
  sync ??= wsl("asterisk", "cat", "/var/log/asterisk/cdr-custom/campus.csv")
    .then(async ({ stdout }) => {
      await importCalls(stdout);
      last = Date.now();
    })
    .catch(() => {
      console.warn("CDR import unavailable, serving saved history");
    })
    .finally(() => {
      sync = undefined;
    });
  await sync;
}
