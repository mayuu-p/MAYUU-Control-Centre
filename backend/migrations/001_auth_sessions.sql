-- Additive migration only. Does not alter or delete existing MAYUU LABS tables/data.
CREATE TABLE IF NOT EXISTS public.auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  csrf_hash char(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  user_agent text,
  ip_address inet
);

CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx
  ON public.auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx
  ON public.auth_sessions(expires_at);
CREATE INDEX IF NOT EXISTS auth_sessions_active_token_idx
  ON public.auth_sessions(token_hash)
  WHERE revoked_at IS NULL;
