-- Migration 004 (Final): WebAuthn Biometric Passkeys & Trusted Devices
-- Aligned with ZarnixPay's custom SMS OTP + Passkey + tl_session architecture.
-- ZarnixPay users do NOT use Supabase Auth (auth.uid() is NULL); all DB access
-- goes through Next.js API routes using SUPABASE_SERVICE_ROLE_KEY after verifying tl_session.
-- Safe to run multiple times (idempotent).

-- 1. Trusted Devices Table
CREATE TABLE IF NOT EXISTS public.trusted_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  device_token_hash TEXT NOT NULL,
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'unknown' CHECK (device_type IN ('mobile', 'tablet', 'desktop', 'unknown')),
  browser TEXT NOT NULL DEFAULT 'متصفح غير معروف',
  os TEXT NOT NULL DEFAULT 'نظام غير معروف',
  user_agent TEXT,
  ip_address TEXT,
  is_trusted BOOLEAN NOT NULL DEFAULT TRUE,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Drop full-table unique constraint if created by an earlier draft and enforce uniqueness on active devices only
ALTER TABLE public.trusted_devices
  DROP CONSTRAINT IF EXISTS trusted_devices_user_id_device_token_hash_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trusted_devices_active_token
  ON public.trusted_devices (user_id, device_token_hash)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_trusted_devices_user_active
  ON public.trusted_devices (user_id, last_active_at DESC)
  WHERE revoked_at IS NULL;

-- 2. WebAuthn User Passkeys Table (Stores PUBLIC KEYS only — zero biometric data on server)
CREATE TABLE IF NOT EXISTS public.user_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  credential_id TEXT UNIQUE NOT NULL,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  device_type TEXT NOT NULL DEFAULT 'singleDevice',
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  transports JSONB NOT NULL DEFAULT '[]'::jsonb,
  aaguid TEXT,
  friendly_name TEXT NOT NULL DEFAULT 'مفتاح المرور البيومتري',
  rp_id TEXT NOT NULL,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_passkeys_user
  ON public.user_passkeys (user_id, created_at DESC);

-- 3. Short-Lived Single-Use WebAuthn Challenges Table
CREATE TABLE IF NOT EXISTS public.webauthn_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('register', 'authenticate')),
  rp_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expires
  ON public.webauthn_challenges (expires_at);

-- 4. Link User Sessions to Trusted Devices for Real Revocation
ALTER TABLE public.user_sessions
  ADD COLUMN IF NOT EXISTS device_id UUID REFERENCES public.trusted_devices(id) ON DELETE CASCADE;

ALTER TABLE public.user_sessions
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_user_sessions_device
  ON public.user_sessions (device_id)
  WHERE revoked_at IS NULL;

-- 5. Strict Server-Only Row Level Security (RLS)
-- Consistent with ZarnixPay's backend service_role model (no auth.uid() policies since auth uses tl_session).
ALTER TABLE public.trusted_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_passkeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webauthn_challenges ENABLE ROW LEVEL SECURITY;

-- Clean up any auth.uid() policies if present from earlier drafts
DROP POLICY IF EXISTS "Users read own trusted devices" ON public.trusted_devices;
DROP POLICY IF EXISTS "Users update own trusted devices" ON public.trusted_devices;
DROP POLICY IF EXISTS "Users delete own trusted devices" ON public.trusted_devices;

DROP POLICY IF EXISTS "Users read own passkeys" ON public.user_passkeys;
DROP POLICY IF EXISTS "Users insert own passkeys" ON public.user_passkeys;
DROP POLICY IF EXISTS "Users update own passkeys" ON public.user_passkeys;
DROP POLICY IF EXISTS "Users delete own passkeys" ON public.user_passkeys;

-- Defense-in-depth: block all direct PostgREST access from anon and authenticated client roles.
-- Only service_role (Next.js server routes) can read/write these tables.
REVOKE ALL ON TABLE public.trusted_devices FROM anon, authenticated;
REVOKE ALL ON TABLE public.user_passkeys FROM anon, authenticated;
REVOKE ALL ON TABLE public.webauthn_challenges FROM anon, authenticated;

GRANT ALL ON TABLE public.trusted_devices TO service_role;
GRANT ALL ON TABLE public.user_passkeys TO service_role;
GRANT ALL ON TABLE public.webauthn_challenges TO service_role;
