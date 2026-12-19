import "dotenv/config";
import { readFile } from "node:fs/promises";
import { pool } from "../src/db.js";

try {
  const sql = await readFile(new URL("../migrations/001_auth_sessions.sql", import.meta.url), "utf8");
  await pool.query("BEGIN");
  try {
    await pool.query(sql);
    await pool.query("COMMIT");
    console.log("Migration 001 applied (additive auth_sessions table).");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  }
} finally {
  await pool.end();
}
