ALTER TABLE public.negocio_perfiles
  ADD COLUMN IF NOT EXISTS publicaciones jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'negocio_perfiles_publicaciones_check'
      AND conrelid = 'public.negocio_perfiles'::regclass
  ) THEN
    ALTER TABLE public.negocio_perfiles
      ADD CONSTRAINT negocio_perfiles_publicaciones_check
      CHECK (jsonb_typeof(publicaciones) = 'object');
  END IF;
END;
$$;
