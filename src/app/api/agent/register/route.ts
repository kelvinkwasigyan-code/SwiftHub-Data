import { NextResponse } from "next/server";
import { alertAdmin } from "@/lib/alerts";
import { sendAgentRegisteredTelegramAlert } from "@/lib/telegram";
import { SESSION_COOKIE, hashPassword, signSessionToken } from "@/lib/auth";
import { normalizeGhanaPhone } from "@/lib/catalog";
import {
  createUser,
  getUserByEmail,
  getUserByReferralCode,
  getUserByStoreSlug,
  getUserByUsername,
  sanitizeStoreLogo,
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
      store_logo_url?: string;
      phone?: string;
      email?: string;
      password?: string;
      region?: string;
      city?: string;
      payout_network?: string;
      payout_number?: string;
      payout_account_name?: string;
      ghana_card_number?: string;
      daily_volume?: string;
      accepted_terms?: boolean;
      referralCode?: string;
    };

    const fullName = (body.full_name || "").trim();
    const storeName = (body.store_name || "").trim();
    const username = (body.username || "").trim().toLowerCase();
    const storeSlug = (body.store_slug || "").trim().toLowerCase();
    const email = (body.email || "").trim().toLowerCase();
    const phone = normalizeGhanaPhone(body.phone || "");
    const password = body.password || "";
    const region = (body.region || "").trim();
    const city = (body.city || "").trim();
    const payoutNetwork = (body.payout_network || "").trim().toUpperCase();
    const payoutNumber = normalizeGhanaPhone(body.payout_number || body.phone || "");
    const payoutAccountName = (body.payout_account_name || "").trim();
    const ghanaCardNumber = (body.ghana_card_number || "").trim().toUpperCase();
    const dailyVolume = (body.daily_volume || "").trim();
    const safeLogo = sanitizeStoreLogo(body.store_logo_url);

    if (!fullName || fullName.length < 2) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }
    if (!storeName || storeName.length < 2) {
      return NextResponse.json(
        { error: "Business / Store Name is required." },
        { status: 400 }
      );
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
    if (!region || !city) {
      return NextResponse.json(
        { error: "Region and City / Town are required." },
        { status: 400 }
      );
    }
    if (!["MTN_MOMO", "TELECEL_CASH", "AT_MONEY"].includes(payoutNetwork)) {
      return NextResponse.json(
        { error: "Select a valid MoMo payout network." },
        { status: 400 }
      );
    }
    if (!payoutNumber) {
      return NextResponse.json(
        { error: "Valid 10-digit MoMo payout number is required." },
        { status: 400 }
      );
    }
    if (!payoutAccountName || payoutAccountName.length < 2) {
      return NextResponse.json(
        { error: "Registered MoMo account name is required." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }
    if (!body.accepted_terms) {
      return NextResponse.json(
        { error: "You must accept the Agent Terms & Refund Policy to register." },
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
      store_name: storeName.slice(0, 60),
      store_logo_url: safeLogo,
      full_name: fullName,
      phone,
      region: region.slice(0, 60),
      city: city.slice(0, 60),
      payout_network: payoutNetwork,
      payout_number: payoutNumber,
      payout_account_name: payoutAccountName.slice(0, 80),
      ghana_card_number: ghanaCardNumber ? ghanaCardNumber.slice(0, 32) : null,
      daily_volume: dailyVolume ? dailyVolume.slice(0, 40) : null,
      accepted_terms_at: new Date().toISOString(),
      password_hash: hashPassword(password),
      role: "AGENT",
      referred_by: referredBy,
    });

    await sendAgentRegisteredTelegramAlert({
      full_name: user.full_name,
      username: user.username,
      phone: user.phone,
      store_name: user.store_name,
    });
    await alertAdmin(
      getEnv(),
      "New Agent Registered",
      `${user.full_name} (@${user.username}) · ${user.store_name} (/shop/${user.store_slug}) · ${region}, ${city} · Phone: ${user.phone}`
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