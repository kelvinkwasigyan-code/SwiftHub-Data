import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { listWalletPasskeys, saveWebAuthnChallenge } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { phoneNumber?: string };
    const phone = normalizeGhanaPhone(body.phoneNumber || "");
    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";

    const keys = phone ? await listWalletPasskeys(phone) : [];
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
      allowCredentials:
        keys.length > 0 ? keys.map((k) => ({ id: k.id })) : undefined,
    });

    const challengeId = await saveWebAuthnChallenge({
      challenge: options.challenge,
      phoneNumber: phone || null,
      purpose: "login",
    });

    const res = NextResponse.json({ options });
    res.cookies.set("wallet_webauthn_auth", challengeId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 300,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start passkey login" },
      { status: 500 }
    );
  }
}