import { z } from "zod";
import {
  ApiError,
  createUser,
  editAccount,
  issueSession,
  login,
  digest,
  fields,
  type User,
} from "./accounts.ts";
import { voice, voiceRoute, syncHistory, queueStatus } from "./voice.ts";
import { database } from "./db.ts";
import { setTimeout as wait } from "node:timers/promises";
import { helpdesk, recordCall } from "./helpdesk.ts";

async function json(req: Request) {
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
  )
    throw new ApiError(415, "Expected application/json");
  const reader = req.body?.getReader();
  if (!reader) throw new ApiError(400, "Missing JSON");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 32768) {
      await reader.cancel();
      throw new ApiError(413, "Body too large");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new ApiError(400, "Invalid JSON");
  }
}
let active = 0;
async function dispatch(req: Request) {
  const url = new URL(req.url);
  const route = req.method + " " + url.pathname.slice("/api/".length);
  const db = await database();
  if (route === "GET health")
    return db.prepare("SELECT 1 AS ok FROM (SELECT max(id) FROM users)").get();
  if (route === "POST login" || route === "POST register") {
    const data = await json(req);
    if (active >= 2) throw new ApiError(429, "Busy, retry later");
    active++;
    try {
      if (route === "POST register") {
        return issueSession(await createUser(data, false, true));
      }
      return await login(data);
    } finally {
      active--;
    }
  }
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) throw new ApiError(401, "Authentication required");
  if (route === "POST pbx/calls") {
    const secret = process.env.CAMPUS_PBX_TOKEN;
    if (!secret || secret.length < 32 || digest(secret) !== digest(token))
      throw new ApiError(403, "PBX access denied");
    return recordCall(await json(req));
  }
  const hash = digest(token);
  const user = (await db
    .prepare(
      "SELECT " +
        fields +
        " FROM users WHERE id=(SELECT userId FROM sessions WHERE digest=? AND expires>?)",
    )
    .get(hash, Date.now())) as User | undefined;
  if (!user) throw new ApiError(401, "Invalid or expired session");
  if (route === "PATCH me" || route === "PATCH me/password") {
    if (active >= 2) throw new ApiError(429, "Busy, retry later");
    active++;
    try {
      return await editAccount(
        user,
        hash,
        await json(req),
        route === "PATCH me/password",
      );
    } finally {
      active--;
    }
  }
  if (route === "GET updates") {
    const msg = await db
      .prepare(
        "SELECT coalesce(max(id),0) AS latest FROM messages WHERE recipientId=?",
      )
      .get(user.id);
    const ticket = await db
      .prepare(
        "SELECT coalesce(max(updatedAt),0) AS latest FROM tickets WHERE studentId=? OR ?",
      )
      .get(user.id, Number(user.role !== "student"));
    return { messages: msg?.latest, tickets: ticket?.latest };
  }
  if (route === "GET voice/route") return voiceRoute();
  if (route === "GET voice") return voice(user);
  if (route === "GET queue") return queueStatus();
  if (route === "GET messages" && url.searchParams.get("wait") === "1") {
    const until = Date.now() + 10000;
    do {
      const batch = await helpdesk(route, user, undefined, url);
      if (
        !Array.isArray(batch) ||
        batch.length ||
        Date.now() >= until ||
        req.signal.aborted
      )
        return batch;
      await wait(350);
      if (
        !(await db
          .prepare("SELECT 1 FROM sessions WHERE digest=? AND expires>?")
          .get(hash, Date.now()))
      )
        throw new ApiError(401, "Invalid or expired session");
    } while (true);
  }
  if (route === "GET calls" || route === "GET analytics") await syncHistory();
  if (route === "POST logout") {
    await db.prepare("DELETE FROM sessions WHERE digest=?").run(hash);
    return { ok: true };
  }
  return helpdesk(
    route,
    user,
    req.method === "GET" ? undefined : await json(req),
    url,
  );
}
export async function handle(req: Request) {
  const reply = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  try {
    return reply(await dispatch(req));
  } catch (err) {
    if (err instanceof ApiError)
      return reply({ error: err.message }, err.status);
    if (err instanceof z.ZodError)
      return reply(
        {
          error: "Invalid input",
          fields: err.issues.map((i) => i.path.join(".")),
        },
        400,
      );
    console.error(err instanceof Error ? err.name : "Unexpected error");
    return reply({ error: "Internal server error" }, 500);
  }
}
