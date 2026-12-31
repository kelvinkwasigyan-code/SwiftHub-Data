import crypto from "node:crypto";
import type { SwiftHubEnv } from "./env";

export const ADMIN_SESSION_COOKIE = "admin_session";

interface AdminTokenPayload {
  sessionId: string;
  exp: number;
}

function getSecret(env: SwiftHubEnv): string {
  return env.SESSION_SECRET || env.ADMIN_PASSWORD || "swifthub-admin-dev-secret";
}

export function signAdminSessionToken(sessionId: string, env: SwiftHubEnv): string {
  const payload: AdminTokenPayload = {
    sessionId,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret(env))
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string | undefined,
  env: SwiftHubEnv
): AdminTokenPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret(env))
    .update(data)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    ) as AdminTokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp || !parsed.sessionId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractCookieFromHeader(
  cookieHeader: string | null,
  name: string
): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function getAdminSessionIdFromRequest(
  req: Request,
  env: SwiftHubEnv
): string | null {
  const token = extractCookieFromHeader(
    req.headers.get("cookie"),
    ADMIN_SESSION_COOKIE
  );
  const parsed = verifyAdminSessionToken(token, env);
  return parsed?.sessionId || null;
}

export function isAdminAuthorized(req: Request, env: SwiftHubEnv): boolean {
  const configured = env.ADMIN_PASSWORD;
  const provided = req.headers.get("x-admin-key");
  if (configured && provided) {
    const a = crypto.createHash("sha256").update(configured).digest();
    const b = crypto.createHash("sha256").update(provided).digest();
    if (crypto.timingSafeEqual(a, b)) return true;
  }

  // Also allow signed HTTP-only admin_session cookie
  return Boolean(getAdminSessionIdFromRequest(req, env));
}

// Pure Node RFC 6238 TOTP 2FA helpers
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = "";
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(secretBuf: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", secretBuf).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(secret: string, token: string): boolean {
  const clean = token.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const secretBuf = decodeBase32(secret);
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  for (const delta of [-1, 0, 1]) {
    if (hotp(secretBuf, currentStep + delta) === clean) {
      return true;
    }
  }
  return false;
}

export function buildTotpUri(secret: string, label = "Admin"): string {
  return `otpauth://totp/SWIFTHUB_DATA:${encodeURIComponent(
    label
  )}?secret=${secret}&issuer=SWIFTHUB_DATA`;
}