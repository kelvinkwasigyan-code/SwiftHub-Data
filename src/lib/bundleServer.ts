import crypto from "node:crypto";
import type { SwiftHubEnv } from "./env";

export interface BundleServerApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
}

function getBaseUrl(env: SwiftHubEnv): string {
  return (env.BUNDLE_SERVER_BASE_URL || "https://bundleserver.com").replace(
    /\/+$/,
    ""
  );
}

async function bsFetch<T = Record<string, unknown>>(
  env: SwiftHubEnv,
  path: string,
  init?: RequestInit
): Promise<BundleServerApiResult<T>> {
  const apiKey = env.BUNDLE_SERVER_API_KEY;
  if (!apiKey) {
    throw new Error("BUNDLE_SERVER_API_KEY is not configured");
  }

  const res = await fetch(`${getBaseUrl(env)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  let data = {} as T;
  try {
    data = (await res.json()) as T;
  } catch {
    data = {} as T;
  }

  return {
    ok: res.ok,
    status: res.status,
    data,
  };
}

export async function getWalletBalance(env: SwiftHubEnv) {
  return bsFetch<{
    balance?: number;
    wallet_balance?: number;
    currency?: string;
    data?: {
      balance?: number;
      stock_balance_ghs?: number;
      earned_profit_ghs?: number;
      currency?: string;
    };
  }>(env, "/api/v1/wallet", { method: "GET" });
}

export async function listWholesaleBundles(env: SwiftHubEnv) {
  return bsFetch<{
    bundles?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
  }>(env, "/api/v1/bundles", { method: "GET" });
}

export async function verifyRecipientNumber(
  env: SwiftHubEnv,
  payload: { phone_number: string; network: string }
) {
  return bsFetch(env, "/api/v1/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function placeDataOrder(
  env: SwiftHubEnv,
  payload: {
    network: "YELLO" | "TELECEL" | "AT_PREMIUM";
    bundle_code: string;
    recipient_phone: string;
    reference: string;
  }
) {
  return bsFetch<{
    id?: string;
    order_id?: string;
    reference?: string;
    status?: string;
    message?: string;
    error?: string;
    data?: { id?: string; order_id?: string; reference?: string; status?: string };
  }>(env, "/api/v1/orders", {
    method: "POST",
    headers: { "Idempotency-Key": payload.reference },
    body: JSON.stringify(payload),
  });
}

export async function pollOrderStatus(env: SwiftHubEnv, reference: string) {
  return bsFetch<{
    id?: string;
    order_id?: string;
    reference?: string;
    status?: string;
    message?: string;
    data?: { status?: string; order_id?: string; failure_reason?: string | null };
  }>(env, `/api/v1/orders/${encodeURIComponent(reference)}`, {
    method: "GET",
  });
}

export async function listCheckers(env: SwiftHubEnv) {
  return bsFetch<{
    checkers?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
  }>(env, "/api/v1/checkers", { method: "GET" });
}

export async function orderCheckers(
  env: SwiftHubEnv,
  payload: {
    checker_type: string;
    recipient_phone: string;
    reference: string;
  }
) {
  return bsFetch<{
    serial_number?: string;
    pin?: string;
    order_id?: string;
    reference?: string;
    message?: string;
    data?: { serial_number?: string; pin?: string; order_id?: string };
  }>(env, "/api/v1/checkers/orders", {
    method: "POST",
    headers: { "Idempotency-Key": payload.reference },
    body: JSON.stringify(payload),
  });
}

export async function listSubscriptions(env: SwiftHubEnv) {
  return bsFetch<{
    subscriptions?: Array<Record<string, unknown>>;
    products?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
  }>(env, "/api/v1/subscriptions", { method: "GET" });
}

export async function orderSubscription(
  env: SwiftHubEnv,
  payload: {
    product_id: string;
    recipient_email: string;
    reference: string;
  }
) {
  return bsFetch<{
    voucher_code?: string;
    pin_code?: string;
    order_id?: string;
    reference?: string;
    message?: string;
    data?: { voucher_code?: string; pin_code?: string; order_id?: string };
  }>(env, "/api/v1/subscriptions/orders", {
    method: "POST",
    headers: { "Idempotency-Key": payload.reference },
    body: JSON.stringify(payload),
  });
}

export async function registerAfa(
  env: SwiftHubEnv,
  payload: {
    phone: string;
    full_name: string;
    id_number: string;
    dob: string;
    region: string;
    town: string;
    occupation: string;
    reference: string;
  }
) {
  return bsFetch<{
    id?: string;
    order_id?: string;
    reference?: string;
    status?: string;
    message?: string;
    data?: { id?: string; order_id?: string; status?: string };
  }>(env, "/api/v1/afa", {
    method: "POST",
    headers: { "Idempotency-Key": payload.reference },
    body: JSON.stringify(payload),
  });
}

export function verifyBundleServerWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret?: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex")
    .toLowerCase();

  const received = signatureHeader
    .trim()
    .toLowerCase()
    .replace(/^sha256=/, "");
  if (expected.length !== received.length) return false;
  const aBuf = Buffer.from(expected, "hex");
  const bBuf = Buffer.from(received, "hex");
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}