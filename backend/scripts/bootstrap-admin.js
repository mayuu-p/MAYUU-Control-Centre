import "dotenv/config";
import bcrypt from "bcryptjs";
import { pool } from "../src/db.js";

const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

if (!email || !fullName || !password || password.length < 14 || Buffer.byteLength(password, "utf8") > 72) {
  console.error("Set BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and BOOTSTRAP_ADMIN_PASSWORD (at least 14 characters).");
  process.exit(1);
}

try {
  const count = await pool.query("SELECT count(*)::int AS total FROM public.users");
  if (count.rows[0].total !== 0) {
    throw new Error("Bootstrap refused: public.users is not empty. No user was changed.");
  }

  const role = await pool.query("SELECT id FROM public.roles WHERE name = 'admin' LIMIT 1");
  if (!role.rows[0]) throw new Error("Required role 'admin' is missing from public.roles.");

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO public.users(full_name, email, password_hash, role_id, is_active)
     VALUES ($1, $2, $3, $4, true)`,
    [fullName, email, passwordHash, role.rows[0].id]
  );
  console.log("Initial admin created. Remove bootstrap variables from the deployment environment now.");
} finally {
  await pool.end();
}
