CREATE TABLE IF NOT EXISTS public.account_email_changes (
  usuario_id uuid PRIMARY KEY REFERENCES public.usuarios(id) ON DELETE CASCADE,
  new_email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_email_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_email_changes FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_email_changes TO service_role;
