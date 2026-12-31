import { NextResponse } from "next/server";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  WALLET_SESSION_COOKIE,
  signWalletSessionToken,
  verifySecretValue,
} from "@/lib/walletAuth";
import {
  getWalletByPhone,
  listCustomerTransactions,
  sanitizeWalletProfile,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const body = (await req.json()) as { phoneNumber?: string; pin?: string };
    const phone = normalizeGhanaPhone(body.phoneNumber || "");
    const pin = (body.pin || "").trim();

    if (!phone || !pin) {
      return NextResponse.json(
        { error: "Phone number and PIN are required." },
        { status: 400 }
      );
    }

    const rl = checkRateLimit(`wallet-login:${ip}:${phone}`, 8, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a minute and try again." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const wallet = await getWalletByPhone(phone);
    if (!wallet || !verifySecretValue(pin, wallet.pin_hash)) {
      return NextResponse.json(
        { error: "Invalid phone number or PIN." },
        { status: 401 }
      );
    }

    const transactions = await listCustomerTransactions(wallet.phone_number, 50);
    const token = signWalletSessionToken(wallet.phone_number);
    const res = NextResponse.json({
      wallet: sanitizeWalletProfile(wallet),
      transactions,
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
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}