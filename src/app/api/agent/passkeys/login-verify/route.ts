import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { SESSION_COOKIE, signSessionToken } from "@/lib/auth";
import {
  getPasskeyByCredentialId,
  getUserById,
  updatePasskeyCounter,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const store = await cookies();
    const expectedChallenge = store.get("shd_webauthn_auth")?.value;
    if (!expectedChallenge) {
      return NextResponse.json({ error: "Passkey challenge expired" }, { status: 400 });
    }

    const body = (await req.json()) as {
      response: Parameters<typeof verifyAuthenticationResponse>[0]["response"];
    };

    const passkey = await getPasskeyByCredentialId(body.response.id);
    if (!passkey) {
      return NextResponse.json({ error: "Passkey not recognized" }, { status: 401 });
    }

    const user = await getUserById(passkey.user_id);
    if (!user || user.is_suspended) {
      return NextResponse.json({ error: "Account unavailable" }, { status: 403 });
    }

    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";
    const origin = process.env.WEBAUTHN_ORIGIN || "http://localhost:3000";

    const verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: passkey.credential_id,
        publicKey: new Uint8Array(Buffer.from(passkey.public_key, "base64url")),
        counter: passkey.counter,
      },
    });

    if (!verification.verified) {
      return NextResponse.json({ error: "Passkey verification failed" }, { status: 401 });
    }

    await updatePasskeyCounter(
      passkey.credential_id,
      verification.authenticationInfo.newCounter
    );

    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const res = NextResponse.json({ ok: true });
    res.cookies.delete("shd_webauthn_auth");
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Passkey login failed" },
      { status: 500 }
    );
  }
}