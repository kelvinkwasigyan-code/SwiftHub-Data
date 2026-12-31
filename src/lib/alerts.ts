import { sendResendEmail } from "./email";
import type { SwiftHubEnv } from "./env";

export async function alertAdmin(
  env: SwiftHubEnv,
  title: string,
  message: string
): Promise<void> {
  const fullText = `[SWIFTHUB DATA ALERT] ${title}\n${message}`;
  console.warn(fullText);

  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (botToken && chatId) {
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: fullText,
        }),
      });
    } catch (err) {
      console.error("[Telegram alert failed]", err);
    }
  }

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