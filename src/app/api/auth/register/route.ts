import { NextResponse } from "next/server";
import { SESSION_COOKIE, hashPassword, signSessionToken } from "@/lib/auth";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { createUser, getUserByEmail, getUserByReferralCode } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      full_name?: string;
      email?: string;
      phone?: string;
      password?: string;
      referralCode?: string;
    };

    const fullName = (body.full_name || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const phone = normalizeGhanaPhone(body.phone || "");
    const password = body.password || "";

    if (!fullName || fullName.length < 2) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
    }
    if (!phone) {
      return NextResponse.json(
        { error: "Valid 10-digit Ghana phone number is required." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    const existing = await getUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    let referredBy: string | null = null;
    if (body.referralCode?.trim()) {
      const refUser = await getUserByReferralCode(body.referralCode);
      if (refUser) referredBy = refUser.referral_code;
    }

    const user = await createUser({
      email,
      full_name: fullName,
      phone,
      password_hash: hashPassword(password),
      role: "AGENT",
      referred_by: referredBy,
    });

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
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