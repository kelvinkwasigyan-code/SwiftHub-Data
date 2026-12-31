import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { getSessionFromCookies } from "@/lib/auth";
import { getUserById, listUserPasskeys } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserById(session.userId);
    if (!user) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const rpID = process.env.WEBAUTHN_RP_ID || "localhost";
    const existing = await listUserPasskeys(user.id);

    const options = await generateRegistrationOptions({
      rpName: "SWIFTHUB DATA",
      rpID,
      userName: user.email,
      userDisplayName: user.full_name,
      attestationType: "none",
      excludeCredentials: existing.map((k) => ({ id: k.credential_id })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });

    const res = NextResponse.json(options);
    res.cookies.set("shd_webauthn_reg", options.challenge, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 300,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate options" },
      { status: 500 }
    );
  }
}