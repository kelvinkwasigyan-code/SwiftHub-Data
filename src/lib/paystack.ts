import crypto from "node:crypto";

export interface PaystackInitializeResponse {
  status: boolean;
  message: string;
  data?: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

export interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data?: {
    status: string;
    reference: string;
    amount: number;
    currency: string;
    paid_at?: string;
    customer?: {
      email?: string;
    };
  };
}

export async function initializePaystackTransaction(
  secretKey: string,
  params: {
    email: string;
    amountPesewas: number;
    reference: string;
    callbackUrl: string;
    metadata?: Record<string, unknown>;
  }
): Promise<PaystackInitializeResponse> {
  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: params.email,
      amount: params.amountPesewas,
      currency: "GHS",
      channels: ["mobile_money", "card"],
      reference: params.reference,
      callback_url: params.callbackUrl,
      metadata: params.metadata ?? {},
    }),
  });

  const data = (await res.json()) as PaystackInitializeResponse;
  if (!res.ok || !data.status || !data.data?.authorization_url) {
    throw new Error(data.message || `Paystack initialize failed (${res.status})`);
  }
  return data;
}

export async function verifyPaystackTransaction(
  secretKey: string,
  reference: string
): Promise<PaystackVerifyResponse> {
  const res = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
    }
  );
  const data = (await res.json()) as PaystackVerifyResponse;
  if (!res.ok) {
    throw new Error(data.message || `Paystack verify failed (${res.status})`);
  }
  return data;
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const aClean = aHex.trim().toLowerCase();
  const bClean = bHex.trim().toLowerCase();
  if (!aClean || aClean.length !== bClean.length) return false;
  const aBuf = Buffer.from(aClean, "hex");
  const bBuf = Buffer.from(bClean, "hex");
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function verifyPaystackWebhookSignature(
  rawBody: string,
  headers: Headers,
  webhookSecret?: string,
  secretKey?: string
): boolean {
  const modernSig = headers.get("paystack-signature");
  if (modernSig && webhookSecret) {
    const expected = crypto
      .createHmac("sha512", webhookSecret)
      .update(rawBody)
      .digest("hex");
    if (timingSafeHexEqual(expected, modernSig)) {
      return true;
    }
  }

  const legacySig = headers.get("x-paystack-signature");
  const legacyKey = secretKey || webhookSecret;
  if (legacySig && legacyKey) {
    const expected = crypto
      .createHmac("sha512", legacyKey)
      .update(rawBody)
      .digest("hex");
    if (timingSafeHexEqual(expected, legacySig)) {
      return true;
    }
  }

  return false;
}