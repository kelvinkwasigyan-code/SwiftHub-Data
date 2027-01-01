import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { logWebhookEvent } from "@/lib/adminDb";
import { escapeTelegramHtml, formatAccraTime, sendTelegramAlert } from "@/lib/telegram";

export const dynamic = "force-dynamic";

function verifyResendSvixSignature(
  rawBody: string,
  headers: Headers,
  secret: string | undefined
): boolean {
  const cleanSecret = secret?.trim();
  if (!cleanSecret) return false;

  const svixId = headers.get("svix-id");
  const svixTimestamp = headers.get("svix-timestamp");
  const svixSignature = headers.get("svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) return false;

  // 5-minute replay tolerance
  const tsSeconds = Number(svixTimestamp);
  if (!Number.isFinite(tsSeconds)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsSeconds) > 300) {
    return false;
  }

  const secretBytes = cleanSecret.startsWith("whsec_")
    ? Buffer.from(cleanSecret.slice(6), "base64")
    : Buffer.from(cleanSecret, "utf8");

  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expected = crypto
    .createHmac("sha256", secretBytes)
    .update(signedContent, "utf8")
    .digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");

  // Header may contain multiple space-separated versioned signatures: "v1,abc v1,def"
  const candidates = svixSignature.split(" ").map((part) => part.trim());
  for (const part of candidates) {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) continue;
    const sigBuf = Buffer.from(sig, "utf8");
    if (
      sigBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return true;
    }
  }
  return false;
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const valid = verifyResendSvixSignature(
      rawBody,
      req.headers,
      process.env.RESEND_WEBHOOK_SECRET
    );
    if (!valid) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as {
      type?: string;
      created_at?: string;
      data?: {
        email_id?: string;
        from?: string;
        to?: string[] | string;
        subject?: string;
        bounce?: { message?: string };
      };
    };

    const eventType = (payload.type || "unknown").toLowerCase();
    const emailId = payload.data?.email_id || null;
    const recipients = Array.isArray(payload.data?.to)
      ? payload.data.to.join(", ")
      : payload.data?.to || "";
    const subject = payload.data?.subject || "";
    const bounceMsg = payload.data?.bounce?.message || "";
    const summary = [
      recipients ? `To: ${recipients}` : "",
      subject ? `Subject: ${subject}` : "",
      bounceMsg ? `Reason: ${bounceMsg}` : "",
    ]
      .filter(Boolean)
      .join(" | ");

    await logWebhookEvent({
      source: "resend",
      eventType,
      matchedRef: emailId,
      status:
        eventType === "email.bounced" || eventType === "email.complained"
          ? "warning"
          : "received",
      payloadSummary: summary || null,
    }).catch((err) => {
      console.error("[resend webhook log error]", err);
    });

    if (eventType === "email.bounced" || eventType === "email.complained") {
      await sendTelegramAlert(
        [
          `<b>${eventType === "email.bounced" ? "📭 Email Bounced (Resend)" : "⚠️ Email Spam Complaint (Resend)"}</b>`,
          recipients ? `To: <code>${escapeTelegramHtml(recipients)}</code>` : "",
          subject ? `Subject: ${escapeTelegramHtml(subject)}` : "",
          bounceMsg ? `Reason: ${escapeTelegramHtml(bounceMsg)}` : "",
          emailId ? `ID: <code>${escapeTelegramHtml(emailId)}</code>` : "",
          `Time: ${escapeTelegramHtml(formatAccraTime())}`,
        ]
          .filter(Boolean)
          .join("\n")
      ).catch((err) => {
        console.error("[resend telegram alert error]", err);
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook error" },
      { status: 400 }
    );
  }
}