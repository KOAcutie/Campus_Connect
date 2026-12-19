import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { z } from "zod";
import { database } from "./db.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export const credentials = z
  .object({
    email: z.string().trim().max(254).email().toLowerCase(),
    password: z.string().min(12).max(128),
  })
  .strict();
export const account = credentials.extend({
  name: z.string().trim().min(1).max(80),
  extension: z.string().regex(/^[1-9][0-9]{3}$/),
  role: z.enum(["student", "agent", "admin"]),
});
export const fields = "id,name,email,role,extension,available";
export type User = {
  id: number;
  role: "student" | "agent" | "admin";
  extension: string;
};
export function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function createUser(input: unknown, first = false, self = false) {
  const { name, email, password, extension, role } = self
    ? {
        ...account
          .pick({ name: true, email: true, password: true })
          .strict()
          .parse(input),
        role: "student",
        extension: null,
      }
    : account.parse(input);
  const salt = randomBytes(16).toString("hex");
  const hash = (await derive(password, salt)).toString("hex");
  const db = await database();
  const row = await db
    .prepare(
      `INSERT INTO users(name,email,password,extension,role)
 SELECT ?,?,?,coalesce(?, (
   WITH RECURSIVE pool(n) AS (SELECT 1002 UNION ALL SELECT n+1 FROM pool WHERE n<1999)
   SELECT CAST(n AS TEXT) FROM pool WHERE CAST(n AS TEXT) NOT IN (SELECT extension FROM users)
   ORDER BY n LIMIT 1
 )),? WHERE (?=0 OR NOT EXISTS(SELECT 1 FROM users))
 AND (?=0 OR (EXISTS(SELECT 1 FROM users WHERE role='admin')
 AND (SELECT count(*) FROM users WHERE extension BETWEEN '1002' AND '1999')<998))
 ON CONFLICT DO NOTHING RETURNING ${fields}`,
    )
    .get(
      name,
      email,
      salt + ":" + hash,
      extension,
      role,
      Number(first),
      Number(self),
    );
  if (!row)
    throw new ApiError(
      409,
      "Account already exists or setup already completed",
    );
  return row;
}
export async function login(input: unknown) {
  const { email, password } = credentials.parse(input);
  const db = await database();
  const row = await db
    .prepare("SELECT " + fields + ",password FROM users WHERE email=?")
    .get(email);
  const [salt, hash] = String(row?.password ?? "dummy:").split(":");
  const key = await derive(password, salt);
  if (
    !row ||
    !timingSafeEqual(key, Buffer.from(hash, "hex")) ||
    !(await db
      .prepare("SELECT 1 FROM users WHERE id=? AND password=? AND email=?")
      .get(row.id, row.password, email))
  )
    throw new ApiError(401, "Invalid credentials");
  const { password: ignored, ...user } = row;
  return issueSession(user);
}

export async function editAccount(
  user: User,
  session: string,
  input: unknown,
  passwordChange: boolean,
) {
  const data = passwordChange
    ? z
        .strictObject({
          currentPassword: credentials.shape.password,
          newPassword: credentials.shape.password,
        })
        .parse(input)
    : z
        .strictObject({
          name: account.shape.name,
          email: credentials.shape.email,
          currentPassword: credentials.shape.password,
        })
        .parse(input);
  const db = await database();
  const prior = String(
    (await db.prepare("SELECT password FROM users WHERE id=?").get(user.id))
      ?.password,
  );
  const [salt, hash] = prior.split(":");
  const check = await derive(data.currentPassword, salt);
  if (!timingSafeEqual(check, Buffer.from(hash, "hex")))
    throw new ApiError(403, "Current password is incorrect.");
  let replacement = prior;
  if ("newPassword" in data) {
    if (data.currentPassword === data.newPassword)
      throw new ApiError(400, "Choose a different password.");
    const fresh = randomBytes(16).toString("hex");
    replacement =
      fresh + ":" + (await derive(data.newPassword, fresh)).toString("hex");
  }
  return db.transaction(async (db) => {
    if (
      !(await db
        .prepare(
          "SELECT 1 FROM sessions WHERE digest=? AND userId=? AND expires>?",
        )
        .get(session, user.id, Date.now()))
    )
      throw new ApiError(401, "Sign in again.");
    const updated =
      "newPassword" in data
        ? await db
            .prepare(
              "UPDATE users SET password=? WHERE id=? AND password=? RETURNING " +
                fields,
            )
            .get(replacement, user.id, prior)
        : await db
            .prepare(
              "UPDATE OR IGNORE users SET name=?,email=? WHERE id=? AND password=? RETURNING " +
                fields,
            )
            .get(data.name, data.email, user.id, prior);
    if (!updated)
      throw new ApiError(
        409,
        "Email already in use or account changed. Check your details.",
      );
    if (passwordChange)
      await db
        .prepare("DELETE FROM sessions WHERE userId=? AND digest<>?")
        .run(user.id, session);
    return updated;
  });
}
export async function issueSession(
  user: Record<string, string | number | null>,
) {
  const db = await database();
  const token = randomBytes(32).toString("hex");
  const expires = Date.now() + 12 * 3600000;
  await db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  await db
    .prepare("INSERT INTO sessions VALUES(?,?,?)")
    .run(digest(token), user.id, expires);
  return { token, expires, user };
}
