import { sendResendEmail } from "./email";
import type { SwiftHubEnv } from "./env";
import { escapeTelegramHtml, formatAccraTime, sendTelegramAlert } from "./telegram";

export async function alertAdmin(
  env: SwiftHubEnv,
  title: string,
  message: string
): Promise<void> {
  const fullText = `[SWIFTHUB DATA ALERT] ${title}\n${message}`;
  console.warn(fullText);

  const html = [
    `<b>⚠️ ${escapeTelegramHtml(title)}</b>`,
    escapeTelegramHtml(message),
    `<i>${escapeTelegramHtml(formatAccraTime())}</i>`,
  ].join("\n");
  await sendTelegramAlert(html);

  const pushUrl = env.ADMIN_ALERT_WEBHOOK_URL?.trim();
  if (pushUrl) {
    try {
      await fetch(pushUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, message, timestamp: new Date().toISOString() }),
      });
    } catch (err) {
      console.error("[Push alert failed]", err);
    }
  }

  const adminEmail =
    process.env.ADMIN_ALERT_EMAIL?.trim() || "agbovesimon22@gmail.com";
  await sendResendEmail({
    to: adminEmail,
    subject: `[SWIFTHUB DATA] ${title}`,
    text: fullText,
  });
}