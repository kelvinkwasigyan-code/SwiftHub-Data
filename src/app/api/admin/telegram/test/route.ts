import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { escapeTelegramHtml, formatAccraTime, sendTelegramAlert } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json(
        { status: "error", message: "Unauthorized" },
        { status: 401 }
      );
    }

    const html = [
      `<b>✅ Swift Hub Data — Telegram Alert Test</b>`,
      `Provider: <b>Bundle Server</b>`,
      `Status: <b>Connected &amp; Live</b>`,
      `Ref: <code>SHD-TEST-OK</code>`,
      `Time: ${escapeTelegramHtml(formatAccraTime())}`,
    ].join("\n");

    const ok = await sendTelegramAlert(html);
    if (!ok) {
      return NextResponse.json(
        {
          status: "error",
          message:
            "Telegram delivery failed. Verify TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.",
        },
        { status: 400 }
      );
    }

    await logAuditEvent({
      actor: "ADMIN",
      action: "TEST_TELEGRAM_SENT",
      details: "Sent HTML test alert via /api/admin/telegram/test",
    }).catch(() => {});

    return NextResponse.json({
      status: "success",
      message: "Test Telegram alert sent successfully!",
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        message: err instanceof Error ? err.message : "Failed to send test alert.",
      },
      { status: 500 }
    );
  }
}