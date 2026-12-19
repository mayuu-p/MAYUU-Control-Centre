import "dotenv/config";
import { readFile } from "node:fs/promises";
import { pool } from "../src/db.js";

const client = await pool.connect();
try {
  const sql = await readFile(new URL("../migrations/001_auth_sessions.sql", import.meta.url), "utf8");
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("COMMIT");
    console.log("Migration 001 applied (additive auth_sessions table).");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
} finally {
  client.release();
  await pool.end();
}
