CREATE TABLE IF NOT EXISTS public.account_password_codes (
  usuario_id uuid PRIMARY KEY REFERENCES public.usuarios(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_password_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_password_codes FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_password_codes TO service_role;
