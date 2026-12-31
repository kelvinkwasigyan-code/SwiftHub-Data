import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import {
  WALLET_SESSION_COOKIE,
  signWalletSessionToken,
} from "@/lib/walletAuth";
import {
  consumeWebAuthnChallenge,
  getWalletByPhone,
  getWalletPasskeyById,
  listCustomerTransactions,
  sanitizeWalletProfile,
  updateWalletPasskeyCounter,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const store = await cookies();
    const challengeId = store.get("wallet_webauthn_auth")?.value;
    if (!challengeId) {
      return NextResponse.json({ error: "Passkey challenge expired" }, { status: 400 });
    }

    const ch = await consumeWebAuthnChallenge(challengeId, "login");
    if (!ch) {
      return NextResponse.json({ error: "Passkey challenge expired" }, { status: 400 });
    }

    const body = (await req.json()) as {
      response: Parameters<typeof verifyAuthenticationResponse>[0]["response"];
    };

    const passkey = await getWalletPasskeyById(body.response.id);
    if (!passkey) {
      return NextResponse.json({ error: "Passkey not recognized" }, { status: 401 });
    }

    const wallet = await getWalletByPhone(passkey.phone_number);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    }

    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";
    const origin = process.env.WEBAUTHN_ORIGIN || "http://localhost:3000";

    const verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: ch.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(Buffer.from(passkey.public_key, "base64url")),
        counter: passkey.counter,
      },
    });

    if (!verification.verified) {
      return NextResponse.json({ error: "Passkey authentication failed" }, { status: 401 });
    }

    await updateWalletPasskeyCounter(
      passkey.id,
      verification.authenticationInfo.newCounter
    );

    const transactions = await listCustomerTransactions(wallet.phone_number, 50);
    const token = signWalletSessionToken(wallet.phone_number);
    const res = NextResponse.json({
      wallet: sanitizeWalletProfile(wallet),
      transactions,
    });
    res.cookies.delete("wallet_webauthn_auth");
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
      { error: err instanceof Error ? err.message : "Passkey sign-in failed" },
      { status: 500 }
    );
  }
}