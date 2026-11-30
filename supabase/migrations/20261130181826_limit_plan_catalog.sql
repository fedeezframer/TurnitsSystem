-- Cap the number of created catalog entries per business, including entries
-- owned by employees and paused/unpublished entries. Deleting frees a slot.
-- Existing rows remain editable after a downgrade or limit change.
CREATE OR REPLACE FUNCTION public.turnits_limit_plan_catalog()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_plan text;
  max_entries integer;
  entry_count bigint;
  entry_name text;
  already_exists boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug IS NOT DISTINCT FROM OLD.slug THEN
    RETURN NEW;
  END IF;
  IF NEW.slug IS NULL THEN
    RETURN NEW;
  END IF;

  -- Different catalog types can be created concurrently without blocking one another.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(NEW.slug), pg_catalog.hashtext(TG_TABLE_NAME));

  SELECT plan INTO current_plan FROM public.usuarios WHERE slug = NEW.slug;
  IF current_plan IS NULL THEN
    RAISE EXCEPTION 'Negocio no encontrado.';
  END IF;
  IF current_plan = 'premium' THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'servicios' THEN
    entry_name := 'servicios';
    max_entries := CASE current_plan WHEN 'gratis' THEN 5 ELSE 10 END;
  ELSIF TG_TABLE_NAME = 'extras' THEN
    entry_name := 'productos';
    max_entries := CASE current_plan WHEN 'gratis' THEN 5 ELSE 10 END;
  ELSIF TG_TABLE_NAME = 'promociones' THEN
    entry_name := 'promociones';
    max_entries := CASE current_plan WHEN 'gratis' THEN 3 ELSE 10 END;
  ELSIF TG_TABLE_NAME = 'membresias' THEN
    entry_name := 'suscripciones';
    max_entries := CASE current_plan WHEN 'gratis' THEN 1 ELSE 5 END;
  ELSE
    RETURN NEW;
  END IF;

  -- The panel retries a creation with the same UUID after a lost response.
  -- Let the existing conflict handler update that row without using a new slot.
  EXECUTE pg_catalog.format('SELECT EXISTS (SELECT 1 FROM %s WHERE id = $1 AND slug = $2)', TG_RELID::pg_catalog.regclass)
    INTO already_exists USING NEW.id, NEW.slug;
  IF already_exists THEN
    RETURN NEW;
  END IF;

  EXECUTE pg_catalog.format('SELECT count(*) FROM %s WHERE slug = $1', TG_RELID::pg_catalog.regclass)
    INTO entry_count USING NEW.slug;
  IF entry_count >= max_entries THEN
    RAISE EXCEPTION 'Límite de %: tu plan permite hasta %. Eliminá uno o mejorá el plan.', entry_name, max_entries
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.turnits_limit_plan_catalog() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS turnits_limit_plan_catalog ON public.servicios;
CREATE TRIGGER turnits_limit_plan_catalog BEFORE INSERT OR UPDATE OF slug ON public.servicios
FOR EACH ROW EXECUTE FUNCTION public.turnits_limit_plan_catalog();

DROP TRIGGER IF EXISTS turnits_limit_plan_catalog ON public.extras;
CREATE TRIGGER turnits_limit_plan_catalog BEFORE INSERT OR UPDATE OF slug ON public.extras
FOR EACH ROW EXECUTE FUNCTION public.turnits_limit_plan_catalog();

DROP TRIGGER IF EXISTS turnits_limit_plan_catalog ON public.promociones;
CREATE TRIGGER turnits_limit_plan_catalog BEFORE INSERT OR UPDATE OF slug ON public.promociones
FOR EACH ROW EXECUTE FUNCTION public.turnits_limit_plan_catalog();

DROP TRIGGER IF EXISTS turnits_limit_plan_catalog ON public.membresias;
CREATE TRIGGER turnits_limit_plan_catalog BEFORE INSERT OR UPDATE OF slug ON public.membresias
FOR EACH ROW EXECUTE FUNCTION public.turnits_limit_plan_catalog();
