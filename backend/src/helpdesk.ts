import { z } from "zod";
import { database } from "./db.ts";
import { ApiError, createUser, fields, type User } from "./accounts.ts";

const id = z.number().int().positive();
const text = (max: number) => z.string().trim().min(1).max(max);
export async function helpdesk(
  route: string,
  user: User,
  body: unknown,
  url: URL,
) {
  const db = await database();
  const admin = user.role === "admin";
  const student = user.role === "student";
  function requireAccess(ok: boolean) {
    if (!ok) throw new ApiError(403, "Forbidden");
  }
  switch (route) {
    case "GET me":
      return user;
    case "POST users":
      requireAccess(admin);
      return createUser(body);
    case "GET users":
      requireAccess(admin);
      return db.prepare("SELECT " + fields + " FROM users ORDER BY name").all();
    case "GET contacts":
      return db
        .prepare(
          `SELECT id,name,role,extension,available FROM users
 WHERE id!=? AND (? !='student' OR role!='student') ORDER BY name`,
        )
        .all(user.id, user.role);
    case "PATCH availability": {
      requireAccess(user.role === "agent");
      const { available } = z
        .strictObject({ available: z.boolean() })
        .parse(body);
      return db
        .prepare(
          "UPDATE users SET available=? WHERE id=? RETURNING id,available",
        )
        .get(Number(available), user.id);
    }
    case "POST tickets": {
      requireAccess(student);
      const { subject, description } = z
        .strictObject({ subject: text(120), description: text(4000) })
        .parse(body);
      const now = Date.now();
      return db
        .prepare(
          "INSERT INTO tickets(studentId,subject,description,createdAt,updatedAt) VALUES(?,?,?,?,?) RETURNING *",
        )
        .get(user.id, subject, description, now, now);
    }
    case "GET tickets":
      return db
        .prepare(
          `SELECT t.*,s.name AS studentName,a.name AS agentName FROM tickets t
          JOIN users s ON s.id=t.studentId LEFT JOIN users a ON a.id=t.agentId
          WHERE t.studentId=? OR ? ORDER BY t.updatedAt DESC,t.id DESC`,
        )
        .all(user.id, Number(!student));
    case "PATCH tickets": {
      const reopen = z
        .strictObject({ id, status: z.literal("open") })
        .safeParse(body);
      if (reopen.success) {
        const ticket = await db
          .prepare(
            `UPDATE tickets SET status='open',agentId=NULL,updatedAt=?
         WHERE id=? AND status='resolved' AND (studentId=? OR ?) RETURNING *`,
          )
          .get(Date.now(), reopen.data.id, user.id, Number(admin));
        if (!ticket)
          throw new ApiError(
            409,
            "Only a resolved ticket you own can be reopened",
          );
        return ticket;
      }
      requireAccess(!student);
      const data = z
        .union([
          z.strictObject({ id, agentId: id }),
          z.strictObject({ id, status: z.literal("resolved") }),
        ])
        .parse(body);
      let result;
      if ("agentId" in data) {
        requireAccess(admin || user.id === data.agentId);
        result = await db
          .prepare(
            `UPDATE tickets SET agentId=?,status='assigned',updatedAt=?
 WHERE id=? AND status!='resolved' AND (agentId IS NULL OR ?)
 AND EXISTS(SELECT 1 FROM users WHERE id=? AND role='agent') RETURNING *`,
          )
          .get(data.agentId, Date.now(), data.id, Number(admin), data.agentId);
      } else {
        result = await db
          .prepare(
            `UPDATE tickets SET status='resolved',updatedAt=?
 WHERE id=? AND status='assigned' AND (agentId=? OR ?) RETURNING *`,
          )
          .get(Date.now(), data.id, user.id, Number(admin));
      }
      if (!result)
        throw new ApiError(409, "Check ticket status and assignment");
      return result;
    }
    case "GET inbox":
      return db
        .prepare(
          `WITH latest AS (
        SELECT CASE WHEN senderId=? THEN recipientId ELSE senderId END AS peer,MAX(id) AS lastId
        FROM messages WHERE senderId=? OR recipientId=? GROUP BY peer)
        SELECT latest.peer,m.* FROM latest JOIN messages m ON m.id=lastId ORDER BY m.id DESC`,
        )
        .all(user.id, user.id, user.id);
    case "POST messages": {
      const { recipientId, body: message } = z
        .strictObject({ recipientId: id, body: text(2000) })
        .parse(body);
      const peer = await db
        .prepare("SELECT role FROM users WHERE id=?")
        .get(recipientId);
      requireAccess(
        !!peer &&
          recipientId !== user.id &&
          (!student || peer.role !== "student"),
      );
      return db
        .prepare(
          "INSERT INTO messages(senderId,recipientId,body,createdAt) VALUES(?,?,?,?) RETURNING *",
        )
        .get(user.id, recipientId, message, Date.now());
    }
    case "GET messages": {
      const peer = z.coerce
        .number()
        .int()
        .positive()
        .parse(url.searchParams.get("peer"));
      const after = z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(url.searchParams.get("after") ?? 0);
      return db
        .prepare(
          `SELECT * FROM messages WHERE id>? AND
 ((senderId=? AND recipientId=?) OR (recipientId=? AND senderId=?)) ORDER BY id LIMIT 100`,
        )
        .all(after, user.id, peer, user.id, peer);
    }
    case "GET calls":
      return db
        .prepare(
          "SELECT * FROM calls WHERE caller=? OR callee=? OR ? ORDER BY startedAt DESC",
        )
        .all(user.extension, user.extension, Number(admin));
    case "GET analytics": {
      requireAccess(admin);
      return {
        tickets: await db
          .prepare(
            "SELECT status,count(*) AS total FROM tickets GROUP BY status",
          )
          .all(),
        calls: await db
          .prepare(
            "SELECT outcome,count(*) AS total,sum(durationSec) AS seconds FROM calls GROUP BY outcome",
          )
          .all(),
        agents: await db
          .prepare(
            "SELECT count(*) AS total,coalesce(sum(available),0) AS available FROM users WHERE role='agent'",
          )
          .get(),
      };
    }
    default:
      throw new ApiError(404, "Unknown endpoint");
  }
}

export async function recordCall(input: unknown) {
  const c = z
    .strictObject({
      pbxId: text(128),
      caller: text(32),
      callee: text(32),
      outcome: z.enum(["answered", "busy", "failed", "missed"]),
      startedAt: id,
      durationSec: z.number().int().nonnegative(),
      codec: text(32).optional(),
    })
    .parse(input);
  const result = await (
    await database()
  )
    .prepare(
      `INSERT INTO calls(pbxId,caller,callee,outcome,startedAt,durationSec,codec)
 VALUES(?,?,?,?,?,?,?) ON CONFLICT(pbxId) DO NOTHING`,
    )
    .run(
      c.pbxId,
      c.caller,
      c.callee,
      c.outcome,
      c.startedAt,
      c.durationSec,
      c.codec ?? null,
    );
  return { inserted: !!result.rowsAffected };
}
