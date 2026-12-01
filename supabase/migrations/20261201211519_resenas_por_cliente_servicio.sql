ALTER TABLE public.resenas
  ADD COLUMN servicio_resena_id uuid,
  ADD COLUMN cliente_resena_clave text,
  ADD CONSTRAINT resenas_cliente_servicio_unique UNIQUE (slug, servicio_resena_id, cliente_resena_clave);

-- Preserve published reviews and use the oldest one to reserve a repeated key.
WITH contacts AS (
  SELECT r.id, r.slug, t.servicio_id, r.created_at,
    CASE
      WHEN nullif(btrim(t.email), '') IS NOT NULL THEN 'email:' || lower(btrim(t.email))
      WHEN length(regexp_replace(coalesce(t.telefono, ''), '[^0-9]', '', 'g')) >= 8
        THEN 'tel:' || regexp_replace(t.telefono, '[^0-9]', '', 'g')
    END AS contact
  FROM public.resenas r JOIN public.turnos t ON t.id = r.turno_id AND t.slug = r.slug
  WHERE r.reserva_resena_id IS NOT NULL AND t.servicio_id IS NOT NULL
), first_reviews AS (
  SELECT DISTINCT ON (slug, servicio_id, contact) id, servicio_id,
    encode(sha256(convert_to(slug || ':' || contact, 'UTF8')), 'hex') AS client_key
  FROM contacts WHERE contact IS NOT NULL
  ORDER BY slug, servicio_id, contact, created_at, id
)
UPDATE public.resenas r
SET servicio_resena_id = f.servicio_id, cliente_resena_clave = f.client_key
FROM first_reviews f WHERE r.id = f.id;
