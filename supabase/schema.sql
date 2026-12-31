-- SWIFTHUB DATA — Supabase Postgres Schema
-- Run this in your Supabase SQL Editor

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE,
  store_slug TEXT UNIQUE,
  store_name TEXT,
  store_logo_url TEXT,
  store_accent_color TEXT DEFAULT '#FFCC00',
  storefront_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  custom_dealer_prices_json TEXT,
  custom_selling_prices_json TEXT,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  region TEXT,
  city TEXT,
  payout_network TEXT,
  payout_number TEXT,
  payout_account_name TEXT,
  ghana_card_number TEXT,
  daily_volume TEXT,
  accepted_terms_at TIMESTAMPTZ,
  role TEXT NOT NULL DEFAULT 'AGENT',     -- AGENT | ADMIN
  password_hash TEXT NOT NULL,
  wallet_balance_pesewas BIGINT NOT NULL DEFAULT 0,
  self_funded_pesewas BIGINT NOT NULL DEFAULT 0,
  admin_funded_pesewas BIGINT NOT NULL DEFAULT 0,
  unpaid_profit_pesewas BIGINT NOT NULL DEFAULT 0,
  referral_code TEXT UNIQUE NOT NULL,
  referred_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  price_tier TEXT NOT NULL DEFAULT 'RETAIL', -- RETAIL | AGENT
  service_type TEXT NOT NULL,                -- DATA | AIRTIME | CHECKER | SUBSCRIPTION | AFA
  network TEXT,                              -- MTN | TELECEL | AIRTELTIGO | DSTV | GOTV | STARTIMES
  bundle_code TEXT,
  package_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  recipient_phone TEXT,
  customer_email TEXT NOT NULL,
  subtotal_pesewas INTEGER NOT NULL DEFAULT 0,
  fee_pesewas INTEGER NOT NULL DEFAULT 0,
  amount_pesewas INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GHS',
  payment_method TEXT NOT NULL DEFAULT 'PAYSTACK', -- PAYSTACK | WALLET
  referral_code TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT',
  -- PENDING_PAYMENT | PAID_PROCESSING | PROCESSING_SUPPLIER | AWAITING_DISPATCH | DELIVERED | FAILED_LOW_STOCK | FAILED_DELIVERY
  payment_reference TEXT,
  paid_at TIMESTAMPTZ,
  idempotency_key TEXT UNIQUE,
  supplier_provider TEXT NOT NULL DEFAULT 'BUNDLESERVER',
  supplier_ref TEXT,
  supplier_order_id TEXT,
  wallet_refunded BOOLEAN NOT NULL DEFAULT FALSE,
  agent_refunded BOOLEAN NOT NULL DEFAULT FALSE,
  credentials_json TEXT,
  afa_details_json TEXT,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- If upgrading an existing orders/users table, ensure new columns exist:
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS username TEXT UNIQUE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_slug TEXT UNIQUE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_name TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_logo_url TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_accent_color TEXT DEFAULT '#FFCC00';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS storefront_unlocked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS custom_dealer_prices_json TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS custom_selling_prices_json TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS self_funded_pesewas BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS admin_funded_pesewas BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS unpaid_profit_pesewas BIGINT NOT NULL DEFAULT 0;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS agent_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS store_slug TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS agent_profit_pesewas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS agent_credited BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS price_tier TEXT NOT NULL DEFAULT 'RETAIL';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS subtotal_pesewas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS fee_pesewas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'PAYSTACK';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS referral_code TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS supplier_provider TEXT NOT NULL DEFAULT 'BUNDLESERVER';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS wallet_refunded BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS agent_refunded BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.network_locks (
  network TEXT PRIMARY KEY,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_failure_at TIMESTAMPTZ,
  maintenance_message TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agent_passkeys (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  credential_id TEXT UNIQUE NOT NULL,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  device_name TEXT NOT NULL DEFAULT 'Passkey',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payout_requests (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount_pesewas INTEGER NOT NULL,
  momo_number TEXT NOT NULL,
  momo_network TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                     -- TOPUP | PURCHASE | COMMISSION | REFUND
  amount_pesewas INTEGER NOT NULL,
  reference TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | COMPLETED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.referral_commissions (
  id TEXT PRIMARY KEY,
  referrer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  referred_email TEXT NOT NULL,
  commission_pesewas INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'CREDITED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(order_id)
);

CREATE INDEX IF NOT EXISTS idx_orders_supplier_ref ON public.orders(supplier_ref);
CREATE INDEX IF NOT EXISTS idx_orders_supplier_order_id ON public.orders(supplier_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_id ON public.wallet_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ref_comm_user_id ON public.referral_commissions(referrer_user_id, created_at DESC);

-- Customer Wallets (phone-keyed retail wallets)
CREATE TABLE IF NOT EXISTS public.wallets (
  phone_number TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT,
  google_sub TEXT UNIQUE,
  pin_hash TEXT NOT NULL,
  balance_pesewas INTEGER NOT NULL DEFAULT 0,
  total_deposited_pesewas INTEGER NOT NULL DEFAULT 0,
  total_spent_pesewas INTEGER NOT NULL DEFAULT 0,
  security_question TEXT,
  security_answer_hash TEXT,
  is_registered BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transactions (
  id TEXT PRIMARY KEY,
  phone_number TEXT NOT NULL REFERENCES public.wallets(phone_number) ON DELETE CASCADE,
  reference TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL, -- deposit | spend | refund | adjustment
  amount_pesewas INTEGER NOT NULL,
  balance_after_pesewas INTEGER NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wallet_passkeys (
  id TEXT PRIMARY KEY,
  phone_number TEXT NOT NULL REFERENCES public.wallets(phone_number) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  device_name TEXT NOT NULL DEFAULT 'My Device',
  transports TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.webauthn_challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  phone_number TEXT,
  purpose TEXT NOT NULL, -- register | login
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_wallet_phone TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS wallet_tx_ref TEXT;

CREATE INDEX IF NOT EXISTS idx_wallet_tx_phone ON public.transactions(phone_number, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_passkeys_phone ON public.wallet_passkeys(phone_number);
CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_exp ON public.webauthn_challenges(expires_at);

-- Admin Sessions, Settings & Webhook Logs
CREATE TABLE IF NOT EXISTS public.admin_sessions (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT 'Admin Browser',
  ip_address TEXT,
  user_agent TEXT,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.store_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.webhook_logs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL, -- paystack | bundleserver
  event_type TEXT NOT NULL,
  matched_ref TEXT,
  status TEXT NOT NULL,
  payload_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_created ON public.webhook_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- Seed Admin profile for Simon Kwabla Agbove (set real password via /agent or ADMIN_PASSWORD)
INSERT INTO public.users (email, full_name, phone, role, password_hash, referral_code)
VALUES (
  'agbovesimon22@gmail.com',
  'Simon Kwabla Agbove',
  '0246309543',
  'ADMIN',
  'seeded-use-admin-password',
  'SIMON-SHD'
)
ON CONFLICT (email) DO NOTHING;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Safe idempotent column migrations for existing deployments
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS payout_network TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS payout_number TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS payout_account_name TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS ghana_card_number TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS daily_volume TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS accepted_terms_at TIMESTAMPTZ;