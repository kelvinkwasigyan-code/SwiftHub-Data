-- Money-Loss Protection & Financial Integrity Constraints (Idempotent)
-- Run in Supabase SQL Editor

-- 1. Prevent negative wallet balances at the database level
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_wallet_balance_non_negative'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_wallet_balance_non_negative CHECK (wallet_balance_pesewas >= 0);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'customer_wallets'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_wallets_balance_non_negative'
  ) THEN
    ALTER TABLE public.customer_wallets
      ADD CONSTRAINT customer_wallets_balance_non_negative CHECK (balance_pesewas >= 0);
  END IF;
END $$;

-- 2. Prevent duplicate credit/refund ledger entries for the same (reference, type)
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_transactions_ref_type_unique
  ON public.wallet_transactions (reference, type);