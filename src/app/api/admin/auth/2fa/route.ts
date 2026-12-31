import { NextResponse } from "next/server";
import {
  buildTotpUri,
  generateTotpSecret,
  isAdminAuthorized,
  verifyTotpCode,
} from "@/lib/adminAuth";
import { getAdminSetting, setAdminSetting } from "@/lib/adminDb";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      action: "setup" | "verify" | "disable";
      code?: string;
    };

    if (body.action === "setup") {
      const secret = generateTotpSecret();
      await setAdminSetting("admin_2fa_pending", { secret });
      return NextResponse.json({
        secret,
        otpauthUri: buildTotpUri(secret, "SWIFTHUB-Admin"),
      });
    }

    if (body.action === "verify") {
      const pending = await getAdminSetting<{ secret: string }>("admin_2fa_pending");
      if (!pending?.secret || !body.code || !verifyTotpCode(pending.secret, body.code)) {
        return NextResponse.json({ error: "Invalid 6-digit code." }, { status: 400 });
      }
      await setAdminSetting("admin_2fa", { enabled: true, secret: pending.secret });
      await logAuditEvent({
        actor: "ADMIN",
        action: "ADMIN_2FA_ENABLED",
        details: "Two-factor authentication enabled",
      });
      return NextResponse.json({ ok: true, enabled: true });
    }

    if (body.action === "disable") {
      await setAdminSetting("admin_2fa", { enabled: false, secret: "" });
      await logAuditEvent({
        actor: "ADMIN",
        action: "ADMIN_2FA_DISABLED",
        details: "Two-factor authentication disabled",
      });
      return NextResponse.json({ ok: true, enabled: false });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "2FA update failed" },
      { status: 500 }
    );
  }
}