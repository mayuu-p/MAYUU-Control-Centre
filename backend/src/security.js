import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function cookieOptions(maxAge) {
  const production = process.env.NODE_ENV === "production";
  const options = {
    secure: production,
    httpOnly: true,
    sameSite: production ? "none" : "lax",
    path: "/",
    ...(maxAge ? { maxAge } : {})
  };
  if (process.env.COOKIE_DOMAIN) options.domain = process.env.COOKIE_DOMAIN;
  return options;
}

export function csrfCookieOptions(maxAge) {
  return { ...cookieOptions(maxAge), httpOnly: false };
}
