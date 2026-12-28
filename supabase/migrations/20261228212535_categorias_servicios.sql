CREATE TABLE public.servicio_categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL REFERENCES public.usuarios(slug) ON DELETE CASCADE,
  titulo text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 80),
  descripcion text NOT NULL DEFAULT '' CHECK (char_length(descripcion) <= 500),
  UNIQUE (slug, id)
);

CREATE UNIQUE INDEX servicio_categorias_slug_titulo
  ON public.servicio_categorias (slug, lower(btrim(titulo)));

ALTER TABLE public.servicio_categorias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.servicio_categorias FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.servicio_categorias TO service_role;

ALTER TABLE public.servicios
  ADD COLUMN categoria_id uuid,
  ADD CONSTRAINT servicios_categoria_fkey
    FOREIGN KEY (slug, categoria_id) REFERENCES public.servicio_categorias (slug, id);

CREATE INDEX servicios_categoria_idx ON public.servicios (slug, categoria_id)
  WHERE categoria_id IS NOT NULL;
