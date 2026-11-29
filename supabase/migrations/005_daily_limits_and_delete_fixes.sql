-- Migration 005: Tiered Daily Trading Limits & Foreign Key Delete Fixes
-- Safe to run multiple times (idempotent).

-- 1. Add configurable daily trading limits to exchange_rates
ALTER TABLE public.exchange_rates
  ADD COLUMN IF NOT EXISTS unverified_daily_limit_usdt NUMERIC(12, 2) NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS verified_daily_limit_usdt NUMERIC(12, 2) NOT NULL DEFAULT 1000;

UPDATE public.exchange_rates
SET
  unverified_daily_limit_usdt = COALESCE(unverified_daily_limit_usdt, 100),
  verified_daily_limit_usdt = COALESCE(verified_daily_limit_usdt, 1000)
WHERE id = 'default';

-- 2. Allow deleting payment accounts and platform wallets safely without breaking historical orders
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_bank_account_id_fkey;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_bank_account_id_fkey
  FOREIGN KEY (bank_account_id)
  REFERENCES public.payment_accounts(id)
  ON DELETE SET NULL;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_platform_wallet_id_fkey;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_platform_wallet_id_fkey
  FOREIGN KEY (platform_wallet_id)
  REFERENCES public.platform_wallets(id)
  ON DELETE SET NULL;

-- 3. Ensure admin sessions cleanly cascade when a staff account is deleted
ALTER TABLE public.admin_sessions
  DROP CONSTRAINT IF EXISTS admin_sessions_staff_id_fkey;

ALTER TABLE public.admin_sessions
  ADD CONSTRAINT admin_sessions_staff_id_fkey
  FOREIGN KEY (staff_id)
  REFERENCES public.admin_staff(id)
  ON DELETE CASCADE;
