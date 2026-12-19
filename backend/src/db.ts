import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";

let connection: DatabaseSync | undefined;
export function database() {
  if (connection) return connection;
  const file = resolve(process.env.CAMPUS_DB || "data/campus.sqlite");
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
 PRAGMA busy_timeout=5000;
 PRAGMA foreign_keys=ON;
 PRAGMA journal_mode=WAL;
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
 `);
  connection = db;
  return db;
}
export function closeDatabase() {
  connection?.close();
  connection = undefined;
}
