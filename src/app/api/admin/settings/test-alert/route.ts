import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { alertAdmin } from "@/lib/alerts";
import { sendResendEmail } from "@/lib/email";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getStoreSettings } from "@/lib/storeSettings";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as { channel?: "telegram" | "email" | "all" };
    const { settings } = await getStoreSettings();
    const adminEmail =
      settings.alerts.alertEmailRecipient?.trim() ||
      process.env.ADMIN_ALERT_EMAIL?.trim() ||
      "agbovesimon22@gmail.com";

    if (body.channel === "telegram") {
      if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
        return NextResponse.json(
          { error: "TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set in .env.local." },
          { status: 400 }
        );
      }
      await alertAdmin(
        env,
        "Test Telegram Alert",
        "SWIFTHUB DATA Admin Portal test notification succeeded."
      );
      await logAuditEvent({
        actor: "ADMIN",
        action: "TEST_TELEGRAM_SENT",
        details: "Sent test alert to Telegram",
      });
      return NextResponse.json({ ok: true, message: "Test Telegram alert sent!" });
    }

    if (body.channel === "email") {
      const result = await sendResendEmail({
        to: adminEmail,
        subject: "SWIFTHUB DATA Test Email",
        text: "Test email delivery from SWIFTHUB DATA Admin Portal via Resend.",
      });
      if (!result.sent) {
        return NextResponse.json(
          { error: result.error || "Email provider returned an error." },
          { status: 400 }
        );
      }
      await logAuditEvent({
        actor: "ADMIN",
        action: "TEST_EMAIL_SENT",
        details: `Sent test email via Resend to ${adminEmail}`,
      });
      return NextResponse.json({ ok: true, message: `Test email sent to ${adminEmail}!` });
    }

    if (body.channel === "all") {
      const results: string[] = [];
      if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
        await alertAdmin(
          env,
          "Test Alert Broadcast",
          "SWIFTHUB DATA Admin Portal multi-channel test alert succeeded."
        );
        results.push("Telegram sent");
      } else {
        results.push("Telegram skipped (not configured)");
      }
      const emailRes = await sendResendEmail({
        to: adminEmail,
        subject: "SWIFTHUB DATA Test Alert",
        text: "Multi-channel test alert from SWIFTHUB DATA Admin Portal.",
      });
      results.push(emailRes.sent ? `Email sent (${adminEmail})` : `Email failed (${emailRes.error || "error"})`);
      await logAuditEvent({
        actor: "ADMIN",
        action: "TEST_ALL_ALERTS_SENT",
        details: results.join(" | "),
      });
      return NextResponse.json({ ok: true, message: results.join(" · ") });
    }

    return NextResponse.json({ error: "Invalid channel" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Test alert failed" },
      { status: 500 }
    );
  }
}