import { NextResponse } from "next/server";
import { alertAdmin } from "@/lib/alerts";
import { SESSION_COOKIE, hashPassword, signSessionToken } from "@/lib/auth";
import { normalizeGhanaPhone } from "@/lib/catalog";
import {
  createUser,
  getUserByEmail,
  getUserByReferralCode,
  getUserByStoreSlug,
  getUserByUsername,
} from "@/lib/db";
import { getEnv } from "@/lib/env";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`agent-reg:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again shortly." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const body = (await req.json()) as {
      full_name?: string;
      username?: string;
      store_slug?: string;
      store_name?: string;
      phone?: string;
      email?: string;
      password?: string;
      referralCode?: string;
    };

    const fullName = (body.full_name || "").trim();
    const username = (body.username || "").trim().toLowerCase();
    const storeSlug = (body.store_slug || "").trim().toLowerCase();
    const email = (body.email || "").trim().toLowerCase();
    const phone = normalizeGhanaPhone(body.phone || "");
    const password = body.password || "";

    if (!fullName || fullName.length < 2) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      return NextResponse.json(
        { error: "Username must be 3–24 lowercase letters, numbers, or underscores." },
        { status: 400 }
      );
    }
    if (!/^[a-z0-9-]{3,30}$/.test(storeSlug)) {
      return NextResponse.json(
        { error: "Store slug must be 3–30 lowercase letters, numbers, or hyphens." },
        { status: 400 }
      );
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }
    if (!phone) {
      return NextResponse.json(
        { error: "Valid 10-digit Ghana phone/WhatsApp number is required." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    const [byEmail, byUsername, bySlug] = await Promise.all([
      getUserByEmail(email),
      getUserByUsername(username),
      getUserByStoreSlug(storeSlug),
    ]);

    if (byEmail) {
      return NextResponse.json({ error: "Email is already registered." }, { status: 409 });
    }
    if (byUsername) {
      return NextResponse.json({ error: "Username is already taken." }, { status: 409 });
    }
    if (bySlug) {
      return NextResponse.json({ error: "Store slug is already taken." }, { status: 409 });
    }

    let referredBy: string | null = null;
    if (body.referralCode?.trim()) {
      const refUser = await getUserByReferralCode(body.referralCode);
      if (refUser) referredBy = refUser.referral_code;
    }

    const user = await createUser({
      email,
      username,
      store_slug: storeSlug,
      store_name: body.store_name?.trim() || `${fullName} Data`,
      full_name: fullName,
      phone,
      password_hash: hashPassword(password),
      role: "AGENT",
      referred_by: referredBy,
    });

    await alertAdmin(
      getEnv(),
      "New Agent Registered",
      `${user.full_name} (@${user.username}) · Store: /shop/${user.store_slug} · Phone: ${user.phone}`
    );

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
        store_name: user.store_name,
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
      { error: err instanceof Error ? err.message : "Registration failed" },
      { status: 500 }
    );
  }
}