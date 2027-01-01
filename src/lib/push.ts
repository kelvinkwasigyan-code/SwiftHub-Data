import * as webpush from "web-push";
import { getAdminSetting, setAdminSetting } from "./adminDb";
import {
  deletePushSubscriptionByEndpoint,
  listAllPushSubscriptions,
  savePushSubscription,
} from "./db";
import { getEnv } from "./env";

export interface StoredWebPushSub {
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt?: string;
}

const GUEST_PUSH_KEY = "guest_push_subscriptions";
const ADMIN_PUSH_KEY = "admin_push_subscriptions";

async function listScopedSubs(key: string): Promise<StoredWebPushSub[]> {
  const rows = await getAdminSetting<StoredWebPushSub[]>(key);
  return Array.isArray(rows) ? rows : [];
}

export async function saveScopedPushSubscription(input: {
  scope: "customer" | "agent" | "admin";
  userId?: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<void> {
  if (input.userId) {
    await savePushSubscription({
      user_id: input.userId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
    });
    if (input.scope !== "admin") return;
  }

  const key = input.scope === "admin" ? ADMIN_PUSH_KEY : GUEST_PUSH_KEY;
  const existing = await listScopedSubs(key);
  const filtered = existing.filter((item) => item.endpoint !== input.endpoint);
  filtered.unshift({
    endpoint: input.endpoint,
    p256dh: input.p256dh,
    auth: input.auth,
    createdAt: new Date().toISOString(),
  });
  await setAdminSetting(key, filtered.slice(0, 500));
}

export async function removeScopedPushSubscription(endpoint: string): Promise<void> {
  await deletePushSubscriptionByEndpoint(endpoint);
  for (const key of [GUEST_PUSH_KEY, ADMIN_PUSH_KEY]) {
    const existing = await listScopedSubs(key);
    if (existing.some((item) => item.endpoint === endpoint)) {
      await setAdminSetting(
        key,
        existing.filter((item) => item.endpoint !== endpoint)
      );
    }
  }
}

export async function sendWebPushToSubscriptions(
  subscriptions: Array<{ endpoint: string; p256dh: string; auth: string }>,
  payload: { title: string; body: string; url?: string }
): Promise<{ sent: number; failed: number }> {
  if (subscriptions.length === 0) return { sent: 0, failed: 0 };
  const env = getEnv();
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:support@swifthubdata.com";

  if (!pub || !priv) {
    console.info(
      `[WEB PUSH SIMULATED -> ${subscriptions.length} subs]`,
      payload.title,
      payload.body
    );
    return { sent: subscriptions.length, failed: 0 };
  }

  webpush.setVapidDetails(subject, pub, priv);
  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/",
    app: env.APP_URL || "",
  });

  let sent = 0;
  let failed = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await removeScopedPushSubscription(sub.endpoint).catch(() => {});
        }
      }
    })
  );

  return { sent, failed };
}

export async function notifyAdminsWebPush(payload: {
  title: string;
  body: string;
  url?: string;
}): Promise<{ sent: number; failed: number }> {
  const subs = await listScopedSubs(ADMIN_PUSH_KEY);
  return sendWebPushToSubscriptions(subs, {
    ...payload,
    url: payload.url || "/shd-ops-portal",
  });
}

export async function broadcastWebPush(payload: {
  title: string;
  body: string;
  url?: string;
}): Promise<{ sent: number; failed: number; total: number }> {
  const [userSubs, guestSubs, adminSubs] = await Promise.all([
    listAllPushSubscriptions(),
    listScopedSubs(GUEST_PUSH_KEY),
    listScopedSubs(ADMIN_PUSH_KEY),
  ]);

  const byEndpoint = new Map<string, StoredWebPushSub>();
  for (const s of [...userSubs, ...guestSubs, ...adminSubs]) {
    if (!byEndpoint.has(s.endpoint)) {
      byEndpoint.set(s.endpoint, {
        endpoint: s.endpoint,
        p256dh: s.p256dh,
        auth: s.auth,
      });
    }
  }

  const uniqueSubs = Array.from(byEndpoint.values());
  const res = await sendWebPushToSubscriptions(uniqueSubs, payload);
  return { ...res, total: uniqueSubs.length };
}