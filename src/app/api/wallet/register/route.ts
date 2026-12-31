import { NextResponse } from "next/server";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  WALLET_SESSION_COOKIE,
  hashSecretValue,
  signWalletSessionToken,
} from "@/lib/walletAuth";
import {
  createWallet,
  getWalletByPhone,
  sanitizeWalletProfile,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`wallet-reg:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again shortly." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const body = (await req.json()) as {
      phoneNumber?: string;
      fullName?: string;
      email?: string;
      pin?: string;
    };

    const phone = normalizeGhanaPhone(body.phoneNumber || "");
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Ghana phone number (e.g. 0241234567)." },
        { status: 400 }
      );
    }

    const fullName = (body.fullName || "").trim();
    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Enter your full name." },
        { status: 400 }
      );
    }

    const pin = (body.pin || "").trim();
    if (!/^\d{4,6}$/.test(pin)) {
      return NextResponse.json(
        { error: "PIN must be 4 to 6 digits." },
        { status: 400 }
      );
    }

    const existing = await getWalletByPhone(phone);
    if (existing) {
      return NextResponse.json(
        { error: "A wallet already exists for this phone number. Please sign in." },
        { status: 409 }
      );
    }

    const wallet = await createWallet({
      phoneNumber: phone,
      fullName,
      email: body.email,
      pinHash: hashSecretValue(pin),
    });

    const token = signWalletSessionToken(wallet.phone_number);
    const res = NextResponse.json({
      wallet: sanitizeWalletProfile(wallet),
      transactions: [],
    });
    res.cookies.set(WALLET_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed" },
      { status: 500 }
    );
  }
}