export type FulfillmentMode = "SIMULATED" | "API" | "MANUAL";

export interface SwiftHubEnv {
  APP_URL?: string;
  FULFILLMENT_MODE?: string;
  SUPPORT_HOURS?: string;
  PAYSTACK_FEE_PERCENT?: string;
  REFERRAL_COMMISSION_PERCENT?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  PAYSTACK_SECRET_KEY?: string;
  PAYSTACK_WEBHOOK_SECRET?: string;
  BUNDLE_SERVER_BASE_URL?: string;
  BUNDLE_SERVER_API_KEY?: string;
  BUNDLE_SERVER_WEBHOOK_SECRET?: string;
  SMS_ALERTS_ENABLED?: string;
  SMS_PROVIDER_URL?: string;
  SMS_API_KEY?: string;
  SMS_SENDER_ID?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  ADMIN_ALERT_WEBHOOK_URL?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  WALLET_SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
}

export function getEnv(): SwiftHubEnv {
  return {
    APP_URL: process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL,
    FULFILLMENT_MODE: process.env.FULFILLMENT_MODE,
    SUPPORT_HOURS: process.env.SUPPORT_HOURS,
    PAYSTACK_FEE_PERCENT: process.env.PAYSTACK_FEE_PERCENT,
    REFERRAL_COMMISSION_PERCENT: process.env.REFERRAL_COMMISSION_PERCENT,
    SUPABASE_URL: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY,
    PAYSTACK_WEBHOOK_SECRET: process.env.PAYSTACK_WEBHOOK_SECRET,
    BUNDLE_SERVER_BASE_URL: process.env.BUNDLE_SERVER_BASE_URL,
    BUNDLE_SERVER_API_KEY: process.env.BUNDLE_SERVER_API_KEY,
    BUNDLE_SERVER_WEBHOOK_SECRET: process.env.BUNDLE_SERVER_WEBHOOK_SECRET,
    SMS_ALERTS_ENABLED: process.env.SMS_ALERTS_ENABLED,
    SMS_PROVIDER_URL: process.env.SMS_PROVIDER_URL,
    SMS_API_KEY: process.env.SMS_API_KEY,
    SMS_SENDER_ID: process.env.SMS_SENDER_ID,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    ADMIN_ALERT_WEBHOOK_URL: process.env.ADMIN_ALERT_WEBHOOK_URL,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    SESSION_SECRET: process.env.SESSION_SECRET,
    WALLET_SESSION_SECRET: process.env.WALLET_SESSION_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  };
}

export function getAppUrl(env: SwiftHubEnv): string {
  const raw = env.APP_URL?.trim();
  if (!raw) return "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function getFulfillmentMode(env: SwiftHubEnv): FulfillmentMode {
  const mode = (env.FULFILLMENT_MODE || "SIMULATED").trim().toUpperCase();
  if (mode === "API" || mode === "MANUAL" || mode === "SIMULATED") {
    return mode;
  }
  return "SIMULATED";
}

export function getPaystackFeePercent(env: SwiftHubEnv): number {
  const n = Number(env.PAYSTACK_FEE_PERCENT ?? "1.95");
  return Number.isFinite(n) && n >= 0 ? n : 1.95;
}

export function getAgentDepositFeePercent(): number {
  const n = Number(process.env.AGENT_DEPOSIT_FEE_PERCENT ?? "4.0");
  return Number.isFinite(n) && n >= 0 ? n : 4.0;
}

export function getStorefrontUnlockFeeGhs(): number {
  const n = Number(process.env.STOREFRONT_UNLOCK_FEE ?? "50");
  return Number.isFinite(n) && n >= 0 ? n : 50;
}

export function getReferralCommissionPercent(env: SwiftHubEnv): number {
  const n = Number(env.REFERRAL_COMMISSION_PERCENT ?? "2.0");
  return Number.isFinite(n) && n >= 0 ? n : 2.0;
}

export function runInBackground(promise: Promise<unknown>): void {
  promise.catch((err) => {
    console.error("[background task error]", err);
  });
}