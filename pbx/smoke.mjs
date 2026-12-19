// Local WSL lab only. Keep simulated extensions free.
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createSocket } from "node:dgram";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const wsl = (...args) =>
  execFileSync(
    "wsl.exe",
    ["-d", "CampusConnect", "-u", "root", "--", ...args],
    { encoding: "utf8" },
  ).trim();
const host = wsl("hostname", "-I").split(/\s+/)[0];
assert.match(host, /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/);
const sockets = [];
const id = () => randomBytes(10).toString("hex");
const md5 = (s) => createHash("md5").update(s).digest("hex");
const header = (s, key) =>
  s
    .split("\r\n")
    .find((line) => line.toLowerCase().startsWith(key.toLowerCase() + ":"))
    ?.split(": ")
    .slice(1)
    .join(": ");
const uri = (n) => "sip:" + n + "@" + host;
const sdp = (ip, port) =>
  [
    "v=0",
    "o=lab 1234 1 IN IP4 " + ip,
    "s=Lab",
    "c=IN IP4 " + ip,
    "t=0 0",
    "m=audio " + port + " RTP/AVP 0",
    "a=rtpmap:0 PCMU/8000",
    "a=sendrecv",
    "",
  ].join("\r\n");
const message = (lines, body = "") =>
  [
    ...lines,
    ...(body ? ["Content-Type: application/sdp"] : []),
    "Content-Length: " + Buffer.byteLength(body),
    "",
    body,
  ].join("\r\n");
async function socket(port) {
  const s = createSocket("udp4");
  sockets.push(s);
  s.bind(port, local);
  await once(s, "listening");
  return s;
}
let local, stopRelay;
assert.ok(process.argv.length===2 || (process.argv.length===3 &&
  ["--relay","--queue","--transfer","--transfer-to-windows","--android-agent"].includes(process.argv[2])),
  "Choose one supported call test");
const testRelay = process.argv.includes("--relay");
const windowsTransfer = process.argv.includes("--transfer-to-windows");
const androidAgent = process.argv.includes("--android-agent");
const transferTest = androidAgent || windowsTransfer || process.argv.includes("--transfer");
const agent = testRelay || transferTest ? "2002" : "2001";
const caller = transferTest ? "1002" : "1001";
{
  const live = wsl("asterisk", "-rx", "pjsip show contacts");
  if (androidAgent) assert.match(live,/\b2002\/sip:.*:15060\b.*\sAvail\s/,"Android 2002 is offline");
  if (windowsTransfer || androidAgent) {
    assert.match(live, /\b2001\/sip:.*\sAvail\s/, "Windows 2001 is offline");
    assert.match(wsl("asterisk", "-rx", "core show channels count"), /^0 active channels/m,
      "Wait until the lab is idle");
  }
  assert.doesNotMatch(
    live,
    androidAgent ? /\b1002\/sip:/ : new RegExp("\\b("+caller+"|"+agent+")/sip:"),
    "A test extension is already registered",
  );
}
async function phone(n, port) {
  const via = testRelay && n === "1001";
  const server = via ? "127.0.0.1" : host;
  const password = wsl("cat", "/root/campus/" + n);
  const sip = await socket(0),
    audio = await socket(port),
    control = await socket(port + 1);
  const addr = local + ":" + sip.address().port;
  const contact = "<sip:" + n + "@" + addr + ">";
  const packets = [];
  let echoed = 0,
    rtp = 0,
    rtcp = 0;
  audio.on("message", (b) => {
    if (
      b.length >= 172 &&
      (b[1] & 127) === 0 &&
      b.subarray(-160).equals(Buffer.alloc(160, n === caller ? 0x95 : 0x99))
    )
      rtp++;
    if (
      n === caller &&
      b.length >= 172 &&
      b.subarray(-160).equals(Buffer.alloc(160, 0x99))
    )
      echoed++;
  });
  control.on("message", (b) => {
    if (b[1] === 200 || b[1] === 201) rtcp++;
  });
  const send = (s) => sip.send(s, via ? 15060 : 5060, server);
  sip.on("message", (b) => {
    const s = b.toString();
    if (/^(OPTIONS|BYE|NOTIFY) /.test(s)) reply(s);
    else packets.push(s);
  });
  function reply(s, body = "") {
    send(
      message(
        [
          "SIP/2.0 200 OK",
          ...["Via", "From", "To", "Call-ID", "CSeq"].map(
            (k) =>
              k +
              ": " +
              header(s, k) +
              (k === "To" && !header(s, k).includes(";tag=")
                ? ";tag=desk"
                : ""),
          ),
          "Contact: " + contact,
        ],
        body,
      ),
    );
  }
  async function wait(prefix, method) {
    const attempts=androidAgent && method==="INVITE" && prefix==="SIP/2.0 200" ? 1650 : 250;
    for (let i = 0; i < attempts; i++) {
      const index = packets.findIndex(
        (s) => (s.startsWith(prefix) || (method === "INVITE" && prefix === "SIP/2.0 200" &&
          /^SIP\/2\.0 [3-6]\d\d /.test(s) && header(s, "CSeq") === "2 INVITE")) && header(s, "CSeq")?.endsWith(method),
      );
      if (index >= 0) return packets.splice(index, 1)[0];
      await delay(20);
    }
    throw Error(
      n +
        " waiting for " +
        prefix +
        " " +
        method +
        " received " +
        packets.map((s) => s.split("\r")[0]),
    );
  }
  async function request(method, unregister = false) {
    const registration = method === "REGISTER";
    const target = registration
      ? "sip:" + host
      : uri(process.argv.includes("--queue") ? "6000" : agent);
    let to = "<" + (registration ? uri(n) : target) + ">";
    const from = "<" + uri(n) + ">;tag=" + id(),
      call = id();
    const branches = new Map();
    const transmit = (verb, seq, dest, extra = []) => {
      if (verb === "INVITE") branches.set(seq, id());
      send(
        message(
          [
            verb + " " + dest + " SIP/2.0",
            "Via: SIP/2.0/UDP " + addr + ";rport;branch=z9hG4bK" + (branches.get(seq) ?? id()),
            "Max-Forwards: 70",
            "From: " + from,
            "To: " + to,
            "Call-ID: " + call,
            "CSeq: " + seq + " " + verb,
            "Contact: " + contact,
            ...(registration ? ["Expires: " + (unregister ? 0 : 90)] : []),
            ...extra,
          ],
          verb === "INVITE" ? sdp(local, port) : "",
        ),
      );
    };
    transmit(method, 1, target);
    const challenge = await wait("SIP/2.0 401", method);
    if (!registration) {
      const original = to;
      to = header(challenge, "To");
      transmit("ACK", 1, target);
      to = original;
    }
    const auth = header(challenge, "WWW-Authenticate");
    const value = (k) => auth.match(new RegExp(k + '="([^"]+)"'))?.[1];
    const realm = value("realm"),
      nonce = value("nonce"),
      cnonce = id();
    const response = md5(
      [
        md5([n, realm, password].join(":")),
        nonce,
        "00000001",
        cnonce,
        "auth",
        md5(method + ":" + target),
      ].join(":"),
    );
    const attrs = {
      username: n,
      realm,
      nonce,
      uri: target,
      response,
      cnonce,
      opaque: value("opaque"),
    };
    transmit(method, 2, target, [
      "Authorization: Digest " +
        Object.entries(attrs)
          .filter(([, v]) => v)
          .map(([k, v]) => k + '="' + v + '"')
          .join(", ") +
        ", algorithm=MD5, qop=auth, nc=00000001",
    ]);
    const ok = await wait("SIP/2.0 200", method);
    if (registration) return;
    to = header(ok, "To");
    if (!ok.startsWith("SIP/2.0 200")) {
      transmit("ACK", 2, target);
      throw Error("Call ended before answer: " + ok.split("\r")[0]);
    }
    branches.delete(2);
    const remote = header(ok, "Contact").match(/<([^>]+)>/)[1];
    transmit("ACK", 2, remote);
    return {
      ok,
      hangup: async () => {
        transmit("BYE", 3, remote);
        await wait("SIP/2.0 200", "BYE");
      },
    };
  }
  let playTone = false;
  function stream(s) {
    assert.ok(s.includes("IN IP4 " + server));
    const dest = Number(s.match(/m=audio (\d+) RTP\/AVP 0/)[1]);
    assert.ok(via ? dest === 15062 : dest >= 12000 && dest <= 12039);
    let seq = 0;
    return setInterval(() => {
      const packet = Buffer.alloc(172, n === caller ? 0x99 : 0x95);
      packet.writeUInt16BE(0x8000);
      packet.writeUInt16BE(seq, 2);
      packet.writeUInt32BE(seq++ * 160, 4);
      packet.writeUInt32BE(port, 8);
      // A quiet 400 Hz PCMU tone for half a second every two seconds.
      if (playTone) {
        packet.fill(0xff, 12);
        if (seq % 100 < 25) {
          for (let i = 0; i < 160; i++) packet[12+i] = i % 20 < 10 ? 0xef : 0x6f;
        }
      }
      audio.send(packet, dest, server);
    }, 20);
  }
  return {
    request,
    wait,
    answer: (s) => reply(s, sdp(local, port)),
    stream,
    stats: () => ({ n, rtp, rtcp, echoed }),
    tone: () => { playTone = true; },
    refer: async (invite, target) => {
      const remote = header(invite, "Contact").match(/<([^>]+)>/)[1];
      send(
        message([
          "REFER " + remote + " SIP/2.0",
          "Via: SIP/2.0/UDP " + addr + ";rport;branch=z9hG4bK" + id(),
          "From: " + header(invite, "To") + ";tag=desk",
          "To: " + header(invite, "From"),
          "Call-ID: " + header(invite, "Call-ID"),
          "CSeq: 42 REFER",
          "Max-Forwards: 70",
          "Contact: " + contact,
          "Refer-To: <" + uri(target) + ">",
          "Referred-By: <" + uri(n) + ">",
        ]),
      );
      await wait("SIP/2.0 202", "REFER");
    },
  };
}
async function inspectWindowsTransfer() {
  const inspect = async (command) => (await promisify(execFile)("wsl.exe",
    ["-d","CampusConnect","--","asterisk","-rx",command], {timeout:5000})).stdout;
  for (let i=0; i<(androidAgent?70:32); i++) {
    const lines = (await inspect("core show channels concise")).trim().split(/\r?\n/);
    const leg = (ext) => lines.find(row=>row.startsWith("PJSIP/"+ext+"-"))?.split("!");
    const student=leg("1002"), windows=leg("2001");
    if (windows?.[4]==="Up" && student?.[4]==="Up" && !leg("2002")) {
      const bridge=student[12];
      assert.ok(bridge && bridge!=="<none>" && bridge===windows[12], "Different bridge IDs");
      console.log("Caller 1002 and Windows 2001 share a bridge. Agent 2002 left.");
      const counters=async()=>{
        const report=await inspect("pjsip show channelstats");
        const row=report.split(/\r?\n/).find(line=>line.includes(windows[0].slice(6)));
        assert.ok(row, "Windows call ended before media verification");
        const fields=row.trim().split(/\s+/);
        const start=fields.indexOf(windows[0].slice(6));
        assert.ok(start>=0, "Unknown channel statistics format");
        return {codec:fields[start+2],rx:Number(fields[start+3]),tx:Number(fields[start+7])};
      };
      const before=await counters();
      await delay(7000);
      const after=await counters();
      console.log({windows:after.codec,received:after.rx-before.rx,sent:after.tx-before.tx});
      assert.ok(after.rx>before.rx && after.tx>before.tx, "No two-way Windows RTP growth");
      return;
    }
    await delay(750);
  }
  throw Error("No answered Windows bridge within the transfer window");
}
const timers = [];
try {
  const route = createSocket("udp4");
  sockets.push(route);
  route.connect(5060, host);
  await once(route, "connect");
  local = route.address().address;
  if (testRelay) {
    const { relay } = await import("./relay.mjs");
    stopRelay = await relay("127.0.0.1", "127.0.0.1", host, local);
    local = "127.0.0.1";
  }
  const a = await phone(caller, 30200);
  if(androidAgent){
    await a.request("REGISTER");
    try {
      console.log("Calling Android 2002 from 1002. Answer, then transfer to Windows 2001.");
      const call=await a.request("INVITE");
      try {
        a.tone();
        timers.push(a.stream(call.ok));
        console.log("Android answered. Waiting for transfer.");
        await inspectWindowsTransfer();
        console.log("Caller RTCP reports",a.stats().rtcp);
      } finally { await call.hangup().catch(()=>{}); }
    } finally { await a.request("REGISTER",true); }
  } else {
    local = route.address().address;
    const b = await phone(agent, 30202);
    await Promise.all([a.request("REGISTER"), b.request("REGISTER")]);
    console.log("Registered both lab phones");
    try {
      const [call, invite] = await Promise.all([
        a.request("INVITE"),
        b.wait("INVITE ", "INVITE").then((s) => {
          b.answer(s);
          return s;
        }),
      ]);
      await b.wait("ACK ", "ACK");
      timers.push(a.stream(call.ok), b.stream(invite));
      await delay(8000);
      if (transferTest) {
        assert.equal(a.stats().echoed, 0);
        if (windowsTransfer) a.tone();
        await b.refer(invite, windowsTransfer ? "2001" : "6001");
        clearInterval(timers[1]);
        if (windowsTransfer) {
          console.log("SIP REFER accepted. Answer on Windows and wait for automatic hangup.");
          try { await inspectWindowsTransfer(); }
          finally { await call.hangup().catch(()=>{}); }
        } else {
          await delay(4500);
          assert.ok(a.stats().echoed > 40, "No return audio after transfer");
          console.log("SIP REFER accepted and echo verified");
        }
      }
      if (!windowsTransfer) await call.hangup();
      for (const p of [a, b]) {
        const stats = p.stats();
        console.log(stats);
        assert.ok(stats.rtp > 80);
        assert.ok(stats.rtcp > 0);
      }
    } finally {
      await Promise.all([
        a.request("REGISTER", true),
        b.request("REGISTER", true),
      ]);
    }
  }
} finally {
  timers.forEach(clearInterval);
  stopRelay?.();
  sockets.forEach((s) => s.close());
}
