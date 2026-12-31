import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { setAdminSetting } from "@/lib/adminDb";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { hashSecretValue } from "@/lib/walletAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = (await req.json()) as {
      displayName?: string;
      newPassword?: string;
    };

    if (body.displayName?.trim()) {
      const name = body.displayName.trim().slice(0, 40);
      await setAdminSetting("admin_profile", {
        displayName: name,
        avatarInitial: name.charAt(0).toUpperCase(),
      });
    }

    if (body.newPassword?.trim()) {
      if (body.newPassword.trim().length < 6) {
        return NextResponse.json(
          { error: "New password must be at least 6 characters." },
          { status: 400 }
        );
      }
      await setAdminSetting("admin_password_hash", {
        hash: hashSecretValue(body.newPassword.trim()),
      });
      await logAuditEvent({
        actor: "ADMIN",
        action: "ADMIN_PASSWORD_UPDATED",
        details: "Admin password updated from Security Center",
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update profile" },
      { status: 500 }
    );
  }
}