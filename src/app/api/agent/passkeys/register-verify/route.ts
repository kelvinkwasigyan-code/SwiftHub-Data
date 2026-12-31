import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { getSessionFromCookies } from "@/lib/auth";
import { savePasskey } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const store = await cookies();
    const expectedChallenge = store.get("shd_webauthn_reg")?.value;
    if (!expectedChallenge) {
      return NextResponse.json({ error: "Challenge expired" }, { status: 400 });
    }

    const body = (await req.json()) as {
      response: Parameters<typeof verifyRegistrationResponse>[0]["response"];
      deviceName?: string;
    };

    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";
    const origin = process.env.WEBAUTHN_ORIGIN || "http://localhost:3000";

    const verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json({ error: "Passkey verification failed" }, { status: 400 });
    }

    const { credential } = verification.registrationInfo;
    await savePasskey({
      user_id: session.userId,
      credential_id: credential.id,
      public_key: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      device_name: body.deviceName?.trim() || "Passkey Device",
    });

    const res = NextResponse.json({ ok: true });
    res.cookies.delete("shd_webauthn_reg");
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Passkey registration failed" },
      { status: 500 }
    );
  }
}