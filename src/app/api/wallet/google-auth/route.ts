import { NextResponse } from "next/server";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { getEnv } from "@/lib/env";
import {
  WALLET_SESSION_COOKIE,
  getWalletSessionFromCookies,
  hashSecretValue,
  signWalletSessionToken,
} from "@/lib/walletAuth";
import {
  createWallet,
  getWalletByGoogleSub,
  getWalletByPhone,
  listCustomerTransactions,
  sanitizeWalletProfile,
  updateWalletFields,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      idToken?: string;
      phoneNumber?: string;
      pin?: string;
    };

    if (!body.idToken) {
      return NextResponse.json({ error: "Missing Google ID token." }, { status: 400 });
    }

    const env = getEnv();
    const tokenRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.idToken)}`
    );
    if (!tokenRes.ok) {
      return NextResponse.json({ error: "Invalid Google token." }, { status: 401 });
    }

    const info = (await tokenRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      aud?: string;
    };

    if (!info.sub || (env.GOOGLE_CLIENT_ID && info.aud !== env.GOOGLE_CLIENT_ID)) {
      return NextResponse.json({ error: "Google token audience mismatch." }, { status: 401 });
    }

    // If user is already signed into a wallet, link Google to their wallet
    const session = await getWalletSessionFromCookies();
    if (session) {
      const updated = await updateWalletFields(session.phoneNumber, {
        google_sub: info.sub,
        email: info.email?.toLowerCase() || undefined,
      });
      const transactions = await listCustomerTransactions(updated.phone_number, 50);
      return NextResponse.json({
        wallet: sanitizeWalletProfile(updated),
        transactions,
      });
    }

    let wallet = await getWalletByGoogleSub(info.sub);
    if (!wallet && body.phoneNumber) {
      const phone = normalizeGhanaPhone(body.phoneNumber);
      if (!phone) {
        return NextResponse.json({ error: "Invalid Ghana phone number." }, { status: 400 });
      }
      const existingByPhone = await getWalletByPhone(phone);
      if (existingByPhone) {
        wallet = await updateWalletFields(phone, {
          google_sub: info.sub,
          email: info.email?.toLowerCase() || existingByPhone.email,
        });
      } else {
        const pin = (body.pin || "").trim();
        if (!/^\d{4,6}$/.test(pin)) {
          return NextResponse.json(
            { error: "Set a 4 to 6 digit PIN to complete wallet creation." },
            { status: 400 }
          );
        }
        wallet = await createWallet({
          phoneNumber: phone,
          fullName: info.name || "SwiftHub Customer",
          email: info.email || null,
          googleSub: info.sub,
          pinHash: hashSecretValue(pin),
        });
      }
    }

    if (!wallet) {
      return NextResponse.json(
        {
          needsPhone: true,
          email: info.email,
          name: info.name,
          error: "Enter your Ghana phone number and a PIN to finish linking your wallet.",
        },
        { status: 400 }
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
      { error: err instanceof Error ? err.message : "Google authentication failed" },
      { status: 500 }
    );
  }
}