import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getEnv } from "./env";

export const WALLET_SESSION_COOKIE = "wallet_session";

export interface WalletSessionPayload {
  phoneNumber: string;
  exp: number;
}

function getWalletSessionSecret(): string {
  const env = getEnv();
  return (
    env.WALLET_SESSION_SECRET ||
    env.SESSION_SECRET ||
    env.ADMIN_PASSWORD ||
    "swifthub-dev-wallet-secret"
  );
}

export function hashSecretValue(value: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(value, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecretValue(value: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(value, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashSecurityAnswer(answer: string): string {
  return hashSecretValue(answer.trim().toLowerCase());
}

export function verifySecurityAnswer(answer: string, storedHash: string): boolean {
  return verifySecretValue(answer.trim().toLowerCase(), storedHash);
}

export function signWalletSessionToken(phoneNumber: string): string {
  const full: WalletSessionPayload = {
    phoneNumber,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 14, // 14 days
  };
  const data = Buffer.from(JSON.stringify(full)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getWalletSessionSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyWalletSessionToken(
  token: string | undefined
): WalletSessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getWalletSessionSecret())
    .update(data)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    ) as WalletSessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp || !parsed.phoneNumber) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getWalletSessionFromCookies(): Promise<WalletSessionPayload | null> {
  const store = await cookies();
  const token = store.get(WALLET_SESSION_COOKIE)?.value;
  return verifyWalletSessionToken(token);
}