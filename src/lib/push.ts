import * as webpush from "web-push";
import { getEnv } from "./env";

export async function sendWebPushToSubscriptions(
  subscriptions: Array<{ endpoint: string; p256dh: string; auth: string }>,
  payload: { title: string; body: string; url?: string }
): Promise<void> {
  if (subscriptions.length === 0) return;
  const env = getEnv();
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:agbovesimon22@gmail.com";

  if (!pub || !priv) {
    console.info(`[WEB PUSH SIMULATED -> ${subscriptions.length} subs]`, payload.title, payload.body);
    return;
  }

  webpush.setVapidDetails(subject, pub, priv);
  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/agent",
    app: env.APP_URL || "",
  });

  await Promise.allSettled(
    subscriptions.map((sub) =>
      webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        body
      )
    )
  );
}