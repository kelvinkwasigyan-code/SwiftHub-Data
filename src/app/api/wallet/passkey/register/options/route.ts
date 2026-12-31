import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import {
  getWalletByPhone,
  listWalletPasskeys,
  saveWebAuthnChallenge,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const wallet = await getWalletByPhone(session.phoneNumber);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    }

    const existing = await listWalletPasskeys(wallet.phone_number);
    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";

    const options = await generateRegistrationOptions({
      rpName: "SWIFTHUB DATA",
      rpID,
      userName: wallet.phone_number,
      userDisplayName: `${wallet.full_name} (${wallet.phone_number})`,
      attestationType: "none",
      excludeCredentials: existing.map((k) => ({ id: k.id })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });

    const challengeId = await saveWebAuthnChallenge({
      challenge: options.challenge,
      phoneNumber: wallet.phone_number,
      purpose: "register",
    });

    const res = NextResponse.json({ options });
    res.cookies.set("wallet_webauthn_ch", challengeId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 300,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to prepare passkey" },
      { status: 500 }
    );
  }
}