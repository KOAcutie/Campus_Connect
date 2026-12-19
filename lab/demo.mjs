// Read-only PBX observer. Never originate a call or print raw PBX output.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export function bridge(text, extensions, departed) {
  const rows = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split("!"));
  const legs = (ext) =>
    rows.filter((r) => r[0].startsWith("PJSIP/" + ext + "-"));
  if (departed && legs(departed).length) return;
  const pair = extensions.map((ext) => legs(ext));
  if (pair.some((items) => items.length !== 1 || items[0][4] !== "Up")) return;
  const [[a], [b]] = pair;
  if (!a[12] || a[12] === "<none>" || a[12] !== b[12]) return;
  return { id: a[12], channels: [a[0].slice(6), b[0].slice(6)] };
}

export function sample(report, channels) {
  const rows = report
    .trim()
    .split(/\r?\n/)
    .map((row) => row.trim().split(/\s+/));
  return channels.map((channel) => {
    const row = rows.find((fields) => fields.includes(channel));
    if (!row) return;
    const i = row.indexOf(channel);
    const counts = [3, 7].map((offset) => Number(row[i + offset]));
    if (!counts.every((n) => Number.isSafeInteger(n) && n >= 0)) return;
    return { channel, codec: row[i + 2], rx: counts[0], tx: counts[1] };
  });
}

export function growth(first, last) {
  if (!first || first.id !== last.id) return;
  const delta = last.stats.map((v, i) => {
    const old = first.stats[i];
    if (!v || !old || old.channel !== v.channel || old.codec !== v.codec)
      return;
    return {
      extension: v.channel.split("-")[0],
      codec: v.codec,
      received: v.rx - old.rx,
      sent: v.tx - old.tx,
    };
  });
  if (
    delta.length === 2 &&
    delta.every((d) => d && d.received > 0 && d.sent > 0)
  )
    return delta;
}

const run = promisify(execFile);
async function inspect(command) {
  return (
    await run(
      "wsl.exe",
      ["-d", "CampusConnect", "--", "asterisk", "-rx", command],
      { timeout: 5000, windowsHide: true },
    )
  ).stdout;
}
async function monitor() {
  const transfer = process.argv.includes("--transfer");
  const extensions = [transfer ? "1002" : "1001", "2001"];
  const read = async () =>
    bridge(
      await inspect("core show channels concise"),
      extensions,
      transfer ? "2002" : undefined,
    );
  console.log(
    "Waiting up to two minutes for",
    extensions.join(" and "),
    "to share a bridge.",
  );
  const until = Date.now() + 120000;
  let first;
  while (Date.now() < until) {
    const call = await read();
    if (call) {
      const stats = sample(
        await inspect("pjsip show channelstats"),
        call.channels,
      );
      if (stats.every(Boolean)) {
        const current = { ...call, stats };
        if (
          !first ||
          first.id !== call.id ||
          first.channels.join() !== call.channels.join()
        ) {
          first = current;
          console.log("Connected. Exchange spoken phrases now.");
        } else {
          const delta = growth(first, current);
          if (delta && (await read())?.id === call.id) {
            console.table(delta);
            console.log(
              "RTP packet growth from Asterisk's perspective. Confirm speech with both people.",
            );
            return;
          }
        }
      }
    } else first = undefined;
    await delay(first ? 5000 : 1500);
  }
  throw Error(
    "No verified two-way RTP sample. Check extensions and media, then retry.",
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  monitor().catch((error) => {
    console.error(error.message.split("\n")[0]);
    process.exitCode = 1;
  });
