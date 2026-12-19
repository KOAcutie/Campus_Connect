// Single-phone UDP lab relay for a NAT-mode WSL instance.
// Fixed peers, audio only. No SIP credentials or media are logged.
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";

export async function relay(lan, phone, pbx, inside) {
  const ips = Object.values(networkInterfaces())
    .flat()
    .map((a) => a.address);
  if (
    ![lan, phone, pbx, inside].every(isIPv4) ||
    !ips.includes(lan) ||
    !ips.includes(inside) ||
    ![lan, phone, pbx, inside].every((ip) =>
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(ip),
    )
  )
    throw Error("Expected local lab addresses");
  const sockets = [];
  const bind = async (ip, port) => {
    const s = createSocket("udp4");
    sockets.push(s);
    s.bind(port, ip);
    await once(s, "listening");
    return s;
  };
  const pairs = [];
  for (const [ip, peer] of [
    [lan, phone],
    [inside, pbx],
  ]) {
    const sip = await bind(ip, 15060),
      rtp = await bind(ip, 15062),
      rtcp = await bind(ip, 15063);
    pairs.push({
      ip,
      peer,
      sip,
      rtp,
      rtcp,
      signal: peer === pbx ? 5060 : 0,
      media: 0,
      control: 0,
    });
  }
  for (const [i, src] of pairs.entries()) {
    const dst = pairs[1 - i];
    src.sip.on("message", (buf, from) => {
      if (
        from.address !== src.peer ||
        (i === 1 && from.port !== 5060) ||
        buf.length > 16384
      )
        return;
      let msg = buf.toString("latin1");
      const split = msg.indexOf("\r\n\r\n");
      if (split < 0 || !msg.slice(0, split).includes("SIP/2.0")) return;
      if (!i) src.signal = from.port;
      if (!dst.signal) return;
      let head = msg.slice(0, split),
        body = msg.slice(split + 4);
      if (/^Content-Type:\s*application\/sdp/im.test(head)) {
        const m = body.match(/^m=audio (\d+) /m);
        if (m && Number(m[1])) {
          const port = Number(m[1]);
          if (
            port < 1024 ||
            port > 65534 ||
            (i === 1 && (port < 12000 || port > 12039))
          )
            return;
          src.media = port;
          src.control = Number(body.match(/^a=rtcp:(\d+)/m)?.[1] || port + 1);
          if (src.control < 1024 || src.control > 65535) src.control = port + 1;
          body = body
            .replace(/^c=IN IP4 (?!0\.0\.0\.0)[\d.]+/gm, "c=IN IP4 " + dst.ip)
            .replace(/^m=audio \d+ /m, "m=audio 15062 ")
            .replace(/^a=rtcp:[^\r\n]*/gm, "a=rtcp:15063 IN IP4 " + dst.ip);
          head = head.replace(
            /^(Content-Length|l):\s*\d+/im,
            "Content-Length: " + body.length,
          );
        }
      }
      head = head.replace(/^(Contact|m):[^\r\n]+/gim, (line) =>
        line.replace(
          /(sip:(?:[^@;>\s]+@)?)[\d.]+(?::\d+)?/i,
          (_, prefix) => prefix + dst.ip + ":15060",
        ),
      );
      dst.sip.send(
        Buffer.from(head + "\r\n\r\n" + body, "latin1"),
        dst.signal,
        dst.peer,
      );
    });
    for (const [channel, key] of [
      ["rtp", "media"],
      ["rtcp", "control"],
    ]) {
      src[channel].on("message", (buf, from) => {
        if (
          from.address !== src.peer ||
          from.port !== src[key] ||
          !dst[key] ||
          buf.length < 8 ||
          buf[0] >> 6 !== 2
        )
          return;
        dst[channel].send(buf, dst[key], dst.peer);
      });
    }
  }
  return () => sockets.forEach((s) => s.close());
}
if (import.meta.main) {
  const [lan, phone, end] = process.argv.slice(2);
  const stopAt = Math.min(Number(end ?? Infinity), Date.now() + 3600000);
  if (!Number.isFinite(stopAt) || stopAt <= Date.now()) throw Error("Invalid relay deadline");
  const pbx = execFileSync(
    "wsl.exe",
    ["-d", "CampusConnect", "--", "hostname", "-I"],
    { encoding: "utf8" },
  )
    .trim()
    .split(/\s+/)[0];
  const route = createSocket("udp4");
  route.connect(5060, pbx);
  await once(route, "connect");
  const inside = route.address().address;
  route.close();
  const stop = await relay(lan, phone, pbx, inside);
  console.log(
    "Lab SIP " +
      lan +
      ":15060 for " +
      phone +
      " only. Closing at " + new Date(stopAt).toLocaleTimeString(),
  );
  const timer = setTimeout(stop, Math.max(0, stopAt - Date.now()));
  process.once("SIGINT", () => {
    clearTimeout(timer);
    stop();
  });
}
