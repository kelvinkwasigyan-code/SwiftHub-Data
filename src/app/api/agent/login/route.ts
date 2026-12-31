import { NextResponse } from "next/server";
import { SESSION_COOKIE, signSessionToken, verifyPassword } from "@/lib/auth";
import { getUserByEmail, getUserByUsername } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`agent-login:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const body = (await req.json()) as { identifier?: string; email?: string; password?: string };
    const identifier = (body.identifier || body.email || "").trim().toLowerCase();
    const password = body.password || "";

    if (!identifier || !password) {
      return NextResponse.json(
        { error: "Email/username and password are required." },
        { status: 400 }
      );
    }

    const user = identifier.includes("@")
      ? await getUserByEmail(identifier)
      : await getUserByUsername(identifier);

    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    if (user.is_suspended) {
      return NextResponse.json(
        { error: "Your agent account is currently suspended. Contact support." },
        { status: 403 }
      );
    }

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        store_slug: user.store_slug,
        storefront_unlocked: user.storefront_unlocked,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role,
        wallet_balance_pesewas: user.wallet_balance_pesewas,
        referral_code: user.referral_code,
      },
    });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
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