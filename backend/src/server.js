import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { pool, query } from "./db.js";
import { issueCsrf, login, logout, requireAuth, requireCsrf, requireRole } from "./auth.js";

const app = express();
const port = Number(process.env.PORT || 8080);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",").map((value) => value.trim()).filter(Boolean);

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, origin || false);
    return callback(new Error("Origin not allowed"));
  },
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-CSRF-Token"]
}));
app.use(express.json({ limit: "20kb", strict: true }));
app.use(cookieParser());

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again later." }
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128).refine((value) => Buffer.byteLength(value, "utf8") <= 72)
});

app.get("/health", async (_req, res) => {
  try {
    await query("SELECT 1");
    res.json({ ok: true, service: "mayuu-labs-api", database: "connected" });
  } catch {
    res.status(503).json({ ok: false, service: "mayuu-labs-api", database: "unavailable" });
  }
});

app.get("/api/auth/csrf", issueCsrf);
app.post("/api/auth/login", loginLimiter, requireCsrf, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password" });
    req.body = parsed.data;
    await login(req, res);
  } catch (error) { next(error); }
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.set("Cache-Control", "no-store").json({ user: req.user });
});
app.post("/api/auth/logout", requireAuth, requireCsrf, async (req, res, next) => {
  try { await logout(req, res); } catch (error) { next(error); }
});

app.get("/api/admin/users", requireAuth, requireRole("admin", "owner"), async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT u.id, u.full_name, u.email, r.name AS role, u.is_active, u.created_at
       FROM public.users u JOIN public.roles r ON r.id = u.role_id
       ORDER BY u.created_at DESC LIMIT 200`
    );
    res.json({ users: result.rows });
  } catch (error) { next(error); }
});

app.get("/api/admin/audit-logs", requireAuth, requireRole("admin", "owner"), async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT id, event_type, description, user_id, created_at
       FROM public.security_logs ORDER BY created_at DESC LIMIT 200`
    );
    res.json({ logs: result.rows });
  } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
  if (error.message === "Origin not allowed") {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  console.error("API error:", error.message);
  res.status(500).json({ error: "Internal server error" });
});

const server = app.listen(port, () => {
  console.log(`MAYUU LABS API listening on port ${port}`);
});

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
