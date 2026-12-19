import { query } from "./db.js";
import { cookieOptions, csrfCookieOptions, randomToken, safeEqual, sha256 } from "./security.js";

const SESSION_COOKIE = "mayuu_session";
const CSRF_COOKIE = "mayuu_csrf";
const ttlHours = Math.min(Math.max(Number(process.env.SESSION_TTL_HOURS || 12), 1), 24 * 7);

export async function issueCsrf(req, res) {
  let token = req.cookies[CSRF_COOKIE];
  const sessionToken = req.cookies[SESSION_COOKIE];
  if (token && sessionToken) {
    const active = await query(
      "SELECT 1 FROM public.auth_sessions WHERE token_hash = $1 AND csrf_hash = $2 AND revoked_at IS NULL AND expires_at > now()",
      [sha256(sessionToken), sha256(token)]
    );
    if (!active.rowCount) token = null;
  } else {
    token = null;
  }
  if (!token) token = randomToken();
  res.cookie(CSRF_COOKIE, token, csrfCookieOptions(30 * 60 * 1000));
  res.set("Cache-Control", "no-store");
  res.json({ csrfToken: token });
}

export function requireCsrf(req, res, next) {
  const cookie = req.cookies[CSRF_COOKIE];
  const header = req.get("x-csrf-token");
  if (!safeEqual(cookie, header)) {
    return res.status(403).json({ error: "CSRF validation failed" });
  }
  next();
}

export async function login(req, res) {
  const { email, password } = req.body;
  const result = await query(
    `SELECT u.id, u.full_name, u.email, u.password_hash, u.is_active, r.name AS role
     FROM public.users u
     JOIN public.roles r ON r.id = u.role_id
     WHERE lower(u.email) = lower($1)
     LIMIT 1`,
    [email]
  );
  const user = result.rows[0];
  const bcrypt = await import("bcryptjs");
  const valid = Boolean(user?.is_active && user.password_hash) &&
    await bcrypt.default.compare(password, user.password_hash);

  if (!valid) {
    await query(
      "INSERT INTO public.security_logs(event_type, description, user_id) VALUES ($1, $2, $3)",
      ["auth.login_failed", "Failed sign-in attempt", user?.id ?? null]
    );
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const sessionToken = randomToken(48);
  const csrfToken = randomToken();
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
  await query(
    `INSERT INTO public.auth_sessions
       (user_id, token_hash, csrf_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [user.id, sha256(sessionToken), sha256(csrfToken), expiresAt,
      req.get("user-agent")?.slice(0, 500) || null, req.ip || null]
  );
  await query(
    "INSERT INTO public.security_logs(event_type, description, user_id) VALUES ($1, $2, $3)",
    ["auth.login_success", "User signed in", user.id]
  );

  const maxAge = ttlHours * 60 * 60 * 1000;
  res.cookie(SESSION_COOKIE, sessionToken, cookieOptions(maxAge));
  res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions(maxAge));
  res.set("Cache-Control", "no-store");
  res.json({ user: publicUser(user) });
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies[SESSION_COOKIE];
    if (!token) return res.status(401).json({ error: "Authentication required" });

    const result = await query(
      `SELECT s.id AS session_id, s.csrf_hash, u.id, u.full_name, u.email,
              u.is_active, r.name AS role
       FROM public.auth_sessions s
       JOIN public.users u ON u.id = s.user_id
       JOIN public.roles r ON r.id = u.role_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL
         AND s.expires_at > now() AND u.is_active = true
       LIMIT 1`,
      [sha256(token)]
    );
    const user = result.rows[0];
    if (!user) return clearSession(res).status(401).json({ error: "Session expired" });

    if (!safeEqual(user.csrf_hash, sha256(req.cookies[CSRF_COOKIE] || ""))) {
      return res.status(403).json({ error: "CSRF token mismatch" });
    }
    await query("UPDATE public.auth_sessions SET last_used_at = now() WHERE id = $1", [user.session_id]);
    req.user = publicUser(user);
    req.sessionId = user.session_id;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    next();
  };
}

export async function logout(req, res) {
  const token = req.cookies[SESSION_COOKIE];
  if (token) {
    await query(
      "UPDATE public.auth_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
      [sha256(token)]
    );
    await query(
      "INSERT INTO public.security_logs(event_type, description, user_id) VALUES ($1, $2, $3)",
      ["auth.logout", "User signed out", req.user.id]
    );
  }
  clearSession(res).status(200).json({ ok: true });
}

export function clearSession(res) {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.clearCookie(CSRF_COOKIE, csrfCookieOptions());
  return res;
}

export function publicUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role
  };
}
