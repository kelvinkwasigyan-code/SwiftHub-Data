import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import { consumeWebAuthnChallenge, saveWalletPasskey } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const store = await cookies();
    const challengeId = store.get("wallet_webauthn_ch")?.value;
    if (!challengeId) {
      return NextResponse.json({ error: "Challenge expired" }, { status: 400 });
    }

    const ch = await consumeWebAuthnChallenge(challengeId, "register");
    if (!ch || ch.phone_number !== session.phoneNumber) {
      return NextResponse.json({ error: "Challenge invalid or expired" }, { status: 400 });
    }

    const body = (await req.json()) as {
      response: Parameters<typeof verifyRegistrationResponse>[0]["response"];
      deviceName?: string;
    };

    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";
    const origin = process.env.WEBAUTHN_ORIGIN || "http://localhost:3000";

    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: ch.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json({ error: "Passkey verification failed" }, { status: 400 });
    }

    const { credential } = verification.registrationInfo;
    await saveWalletPasskey({
      id: credential.id,
      phoneNumber: session.phoneNumber,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      deviceName: (body.deviceName || "My Device").trim().slice(0, 60),
      transports: credential.transports ?? null,
    });

    const res = NextResponse.json({ ok: true });
    res.cookies.delete("wallet_webauthn_ch");
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save passkey" },
      { status: 500 }
    );
  }
}