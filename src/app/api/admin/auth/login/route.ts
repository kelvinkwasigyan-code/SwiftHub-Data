import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  signAdminSessionToken,
  verifyTotpCode,
} from "@/lib/adminAuth";
import { createAdminSession, getAdminSetting } from "@/lib/adminDb";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { checkRateLimit } from "@/lib/rateLimit";
import { verifySecretValue } from "@/lib/walletAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`admin-login:${ip}`, 6, 300_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many failed attempts. Locked for ${rl.retryAfterSec}s.` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const body = (await req.json()) as { password?: string; totpCode?: string };
    const provided = (body.password || "").trim();
    const env = getEnv();

    if (!provided) {
      return NextResponse.json({ error: "Password is required." }, { status: 400 });
    }

    const overrideHash = await getAdminSetting<{ hash: string }>("admin_password_hash");
    let passwordValid = false;

    if (overrideHash?.hash) {
      passwordValid = verifySecretValue(provided, overrideHash.hash);
    }
    if (!passwordValid && env.ADMIN_PASSWORD) {
      const a = crypto.createHash("sha256").update(env.ADMIN_PASSWORD).digest();
      const b = crypto.createHash("sha256").update(provided).digest();
      passwordValid = crypto.timingSafeEqual(a, b);
    }

    if (!passwordValid) {
      await logAuditEvent({
        actor: "SECURITY",
        action: "ADMIN_LOGIN_FAILED",
        details: `Failed login from ${ip}`,
      });
      return NextResponse.json({ error: "Invalid Admin credentials." }, { status: 401 });
    }

    const twoFa = await getAdminSetting<{ enabled: boolean; secret: string }>("admin_2fa");
    if (twoFa?.enabled && twoFa.secret) {
      if (!body.totpCode) {
        return NextResponse.json({ requires2fa: true }, { status: 200 });
      }
      if (!verifyTotpCode(twoFa.secret, body.totpCode)) {
        return NextResponse.json({ error: "Invalid 2FA authenticator code." }, { status: 401 });
      }
    }

    const ua = req.headers.get("user-agent") || "Browser";
    let sessionId = "ASES-LOCAL";
    try {
      const session = await createAdminSession({
        label: ua.includes("Mobile") ? "Mobile Browser" : "Desktop Browser",
        ipAddress: ip,
        userAgent: ua,
      });
      sessionId = session.id;
      await logAuditEvent({
        actor: "ADMIN",
        action: "ADMIN_LOGIN_SUCCESS",
        details: `Session ${sessionId} from ${ip}`,
      });
    } catch {
      // Fallback to stateless signed session if admin_sessions table is not yet migrated/granted
    }

    const token = signAdminSessionToken(sessionId, env);
    const res = NextResponse.json({ ok: true, sessionId });
    res.cookies.set(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}