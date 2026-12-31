import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "preferred",
    });

    const res = NextResponse.json(options);
    res.cookies.set("shd_webauthn_auth", options.challenge, {
      httpOnly: true,
      sameSite: "lax",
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