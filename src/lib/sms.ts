import type { SwiftHubEnv } from "./env";

export async function sendOrderSmsAlert(
  env: SwiftHubEnv,
  recipientPhone: string | null | undefined,
  message: string
): Promise<void> {
  if (!recipientPhone) return;
  if (env.SMS_ALERTS_ENABLED === "false") return;

  const url = env.SMS_PROVIDER_URL?.trim();
  const apiKey = env.SMS_API_KEY?.trim();
  const sender = env.SMS_SENDER_ID?.trim() || "SWIFTHUB";

  if (!url || !apiKey) {
    console.info(`[SMS SIMULATED -> ${recipientPhone}] (${sender}): ${message}`);
    return;
  }

  try {
    await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender,
        recipient: recipientPhone,
        message,
      }),
    });
  } catch (err) {
    console.error("[SMS alert failed]", err);
  }
}