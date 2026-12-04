-- Migration 006: ZarnixPay Viral Profit Engine (Referral Program)
-- Safe to run multiple times (idempotent).
-- Includes strict foreign keys, unique anti-duplication constraints,
-- immutable referral_ledger & referral_audit_logs triggers, and strict RLS.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Ensure immutable trigger function exists
CREATE OR REPLACE FUNCTION public.prevent_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Modifications and deletions are prohibited on immutable ledger/audit tables.';
END;
$$ LANGUAGE plpgsql;

-- 1. Referral Program Settings
CREATE TABLE IF NOT EXISTS public.referral_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  require_kyc_verified BOOLEAN NOT NULL DEFAULT TRUE,
  auto_approve_rewards BOOLEAN NOT NULL DEFAULT FALSE,
  reward_cents INTEGER NOT NULL DEFAULT 10 CHECK (reward_cents >= 0),
  qualifying_usdt NUMERIC(18, 4) NOT NULL DEFAULT 25.0000 CHECK (qualifying_usdt > 0),
  min_withdrawal_cents INTEGER NOT NULL DEFAULT 500 CHECK (min_withdrawal_cents >= 0),
  max_reward_per_user_cents INTEGER CHECK (max_reward_per_user_cents IS NULL OR max_reward_per_user_cents >= 0),
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.referral_settings (
  id,
  is_enabled,
  require_kyc_verified,
  auto_approve_rewards,
  reward_cents,
  qualifying_usdt,
  min_withdrawal_cents,
  max_reward_per_user_cents
)
VALUES ('default', TRUE, TRUE, FALSE, 10, 25.0000, 500, NULL)
ON CONFLICT (id) DO NOTHING;

-- 2. Unique Referral Codes (1 per user)
CREATE TABLE IF NOT EXISTS public.referral_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_codes_user_id ON public.referral_codes (user_id);
CREATE INDEX IF NOT EXISTS idx_referral_codes_code ON public.referral_codes (code);

-- 3. Immutable Customer Referral Attributions (1 referrer per referred customer)
CREATE TABLE IF NOT EXISTS public.referral_attributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  referred_user_id UUID UNIQUE NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referral_code_id UUID NOT NULL REFERENCES public.referral_codes(id) ON DELETE RESTRICT,
  referral_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_kyc' CHECK (
    status IN ('pending_kyc', 'qualified', 'flagged', 'rejected')
  ),
  cumulative_eligible_micro_usdt BIGINT NOT NULL DEFAULT 0 CHECK (cumulative_eligible_micro_usdt >= 0),
  cumulative_rewarded_cents INTEGER NOT NULL DEFAULT 0 CHECK (cumulative_rewarded_cents >= 0),
  is_suspicious BOOLEAN NOT NULL DEFAULT FALSE,
  suspicious_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  signup_ip TEXT,
  signup_device_hash TEXT,
  qualified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_referral_no_self_referral CHECK (referrer_user_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_ref_attr_referrer ON public.referral_attributions (referrer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ref_attr_referred ON public.referral_attributions (referred_user_id);
CREATE INDEX IF NOT EXISTS idx_ref_attr_code ON public.referral_attributions (referral_code);
CREATE INDEX IF NOT EXISTS idx_ref_attr_status ON public.referral_attributions (status);

-- Prevent changing referrer_user_id or referred_user_id once bound
CREATE OR REPLACE FUNCTION public.prevent_referral_reattribution()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.referrer_user_id <> OLD.referrer_user_id OR NEW.referred_user_id <> OLD.referred_user_id THEN
    RAISE EXCEPTION 'Referral attribution cannot be reassigned after creation.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lock_referral_attribution ON public.referral_attributions;
CREATE TRIGGER trg_lock_referral_attribution
BEFORE UPDATE ON public.referral_attributions
FOR EACH ROW EXECUTE FUNCTION public.prevent_referral_reattribution();

-- 4. Per-Transaction Referral Rewards (unique per completed buy order)
CREATE TABLE IF NOT EXISTS public.referral_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attribution_id UUID NOT NULL REFERENCES public.referral_attributions(id) ON DELETE RESTRICT,
  referrer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  referred_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  order_id UUID UNIQUE NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_number TEXT NOT NULL,
  order_usdt_micro BIGINT NOT NULL CHECK (order_usdt_micro > 0),
  cumulative_usdt_micro_after BIGINT NOT NULL CHECK (cumulative_usdt_micro_after >= 0),
  reward_cents INTEGER NOT NULL CHECK (reward_cents >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'paid', 'rejected', 'reversed')
  ),
  exchange_rate_applied NUMERIC(12, 4),
  lyd_amount_fils BIGINT,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  reversed_at TIMESTAMPTZ,
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ref_rewards_referrer ON public.referral_rewards (referrer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ref_rewards_referred ON public.referral_rewards (referred_user_id);
CREATE INDEX IF NOT EXISTS idx_ref_rewards_order ON public.referral_rewards (order_id);
CREATE INDEX IF NOT EXISTS idx_ref_rewards_status ON public.referral_rewards (status, created_at DESC);

-- 5. Immutable Financial Referral Ledger
CREATE TABLE IF NOT EXISTS public.referral_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT UNIQUE NOT NULL,
  referrer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  referred_user_id UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  attribution_id UUID REFERENCES public.referral_attributions(id) ON DELETE RESTRICT,
  reward_id UUID REFERENCES public.referral_rewards(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES public.orders(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (
    entry_type IN (
      'pending_reward',
      'approved_reward',
      'paid_reward',
      'reversal',
      'withdrawal_or_wallet_transfer',
      'admin_adjustment'
    )
  ),
  amount_usd_cents INTEGER NOT NULL,
  exchange_rate_applied NUMERIC(12, 4),
  amount_lyd_fils BIGINT,
  balance_after_approved_cents INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ref_ledger_referrer ON public.referral_ledger (referrer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ref_ledger_referred ON public.referral_ledger (referred_user_id);
CREATE INDEX IF NOT EXISTS idx_ref_ledger_order ON public.referral_ledger (order_id);
CREATE INDEX IF NOT EXISTS idx_ref_ledger_type ON public.referral_ledger (entry_type);

DROP TRIGGER IF EXISTS trg_immutable_referral_ledger ON public.referral_ledger;
CREATE TRIGGER trg_immutable_referral_ledger
BEFORE UPDATE OR DELETE ON public.referral_ledger
FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

-- 6. Immutable Referral Admin Audit Logs
CREATE TABLE IF NOT EXISTS public.referral_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ref_audit_created ON public.referral_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ref_audit_target ON public.referral_audit_logs (target_type, target_id);

DROP TRIGGER IF EXISTS trg_immutable_referral_audit ON public.referral_audit_logs;
CREATE TRIGGER trg_immutable_referral_audit
BEFORE UPDATE OR DELETE ON public.referral_audit_logs
FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation();

-- 7. Strict Row-Level Security (RLS)
-- Only service-role backend routes can write; authenticated users can ONLY read their own records.
ALTER TABLE public.referral_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read referral settings" ON public.referral_settings;
CREATE POLICY "Users read referral settings"
  ON public.referral_settings FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users read own referral code" ON public.referral_codes;
CREATE POLICY "Users read own referral code"
  ON public.referral_codes FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users read own referral attributions" ON public.referral_attributions;
CREATE POLICY "Users read own referral attributions"
  ON public.referral_attributions FOR SELECT
  USING (auth.uid() = referrer_user_id);

DROP POLICY IF EXISTS "Users read own referral rewards" ON public.referral_rewards;
CREATE POLICY "Users read own referral rewards"
  ON public.referral_rewards FOR SELECT
  USING (auth.uid() = referrer_user_id);

DROP POLICY IF EXISTS "Users read own referral ledger" ON public.referral_ledger;
CREATE POLICY "Users read own referral ledger"
  ON public.referral_ledger FOR SELECT
  USING (auth.uid() = referrer_user_id);

-- Defense-in-depth: direct client PostgREST writes prohibited; backend API routes use service_role
REVOKE INSERT, UPDATE, DELETE ON TABLE public.referral_settings FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.referral_codes FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.referral_attributions FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.referral_rewards FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.referral_ledger FROM anon, authenticated;
REVOKE ALL ON TABLE public.referral_audit_logs FROM anon, authenticated;

GRANT ALL ON TABLE public.referral_settings TO service_role;
GRANT ALL ON TABLE public.referral_codes TO service_role;
GRANT ALL ON TABLE public.referral_attributions TO service_role;
GRANT ALL ON TABLE public.referral_rewards TO service_role;
GRANT ALL ON TABLE public.referral_ledger TO service_role;
GRANT ALL ON TABLE public.referral_audit_logs TO service_role;

-- Sync built-in 'admin' system role to include 'referrals' permission if admin_roles exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'admin_roles'
  ) THEN
    UPDATE public.admin_roles
    SET permissions_json = permissions_json || '["referrals"]'::jsonb,
        updated_at = NOW()
    WHERE slug = 'admin'
      AND NOT (permissions_json @> '["referrals"]'::jsonb);
  END IF;
END $$;
