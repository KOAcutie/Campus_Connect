import {
  createClient,
  type Client,
  type Transaction,
} from "@libsql/client/web";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";

export function hosted() {
  return process.env.VERCEL === "1" || process.env.CAMPUS_STORAGE === "turso";
}
let remote: Client | undefined;
function turso() {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (
    !url ||
    !/^libsql:\/\/[a-z0-9.-]+\.turso\.io\/?$/i.test(url) ||
    !authToken?.trim()
  )
    throw Error("Hosted storage requires a Turso database URL and token");
  return (remote ??= createClient({
    url: url.replace("libsql:", "https:"),
    authToken,
  }));
}
const schema = `
 CREATE TABLE IF NOT EXISTS auth_limits(
 bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS authExpiry ON auth_limits(expires);
 CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
 password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','agent','student')),
 extension TEXT UNIQUE NOT NULL, available INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS sessions(
 digest TEXT PRIMARY KEY, userId INTEGER NOT NULL REFERENCES users, expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS sessionExpiry ON sessions(expires);
 CREATE TABLE IF NOT EXISTS tickets(
 id INTEGER PRIMARY KEY, studentId INTEGER NOT NULL REFERENCES users,
 agentId INTEGER REFERENCES users, subject TEXT NOT NULL, description TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','assigned','resolved')),
 createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS messages(
 id INTEGER PRIMARY KEY, senderId INTEGER NOT NULL REFERENCES users,
 recipientId INTEGER NOT NULL REFERENCES users, body TEXT NOT NULL, createdAt INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS conversation ON messages(senderId,recipientId,id);
 CREATE TABLE IF NOT EXISTS calls(
 id INTEGER PRIMARY KEY, pbxId TEXT UNIQUE NOT NULL, caller TEXT NOT NULL,
 callee TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('answered','missed','busy','failed')),
 startedAt INTEGER NOT NULL, durationSec INTEGER NOT NULL, codec TEXT);
 `;
let local: DatabaseSync | undefined;
function sqlite() {
  if (local) return local;
  const file = resolve(process.env.CAMPUS_DB || "data/campus.sqlite");
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;" +
        schema,
    );
  } catch (error) {
    db.close();
    throw error;
  }
  return (local = db);
}
// Keep other requests off the shared SQLite connection during an async transaction.
let tail = Promise.resolve();
function exclusive<T>(work: () => Promise<T>) {
  const result = tail.then(work);
  tail = result.then(
    () => {},
    () => {},
  );
  return result;
}
type Param = string | number | null;
function queries(
  db: DatabaseSync | Client | Transaction,
  inTransaction = false,
) {
  return {
    prepare(sql: string) {
      function execute(args: Param[], write = false) {
        if (!(db instanceof DatabaseSync)) return db.execute({ sql, args });
        const work = async () => {
          const stmt = db.prepare(sql);
          if (write)
            return {
              rows: [],
              rowsAffected: Number(stmt.run(...args).changes),
            };
          const rows = stmt.all(...args) as Record<string, Param>[];
          return { rows, rowsAffected: 0 };
        };
        return inTransaction ? work() : exclusive(work);
      }
      return {
        run: (...args: Param[]) => execute(args, true),
        async get(...args: Param[]) {
          return (await execute(args)).rows.at(0) as
            Record<string, Param> | undefined;
        },
        async all(...args: Param[]) {
          return (await execute(args)).rows;
        },
      };
    },
  };
}
export async function database() {
  const db = hosted() ? turso() : sqlite();
  return {
    ...queries(db),
    async transaction<T>(work: (tx: ReturnType<typeof queries>) => Promise<T>) {
      if (db instanceof DatabaseSync)
        return exclusive(async () => {
          db.exec("BEGIN IMMEDIATE");
          try {
            const result = await work(queries(db, true));
            db.exec("COMMIT");
            return result;
          } catch (error) {
            db.exec("ROLLBACK");
            throw error;
          }
        });
      const tx = await db.transaction("write");
      try {
        const result = await work(queries(tx, true));
        await tx.commit();
        return result;
      } finally {
        tx.close();
      }
    },
  };
}
export async function initializeSchema() {
  if (hosted()) await turso().executeMultiple(schema);
  else sqlite();
}
export function closeDatabase() {
  remote?.close();
  remote = undefined;
  local?.close();
  local = undefined;
}
