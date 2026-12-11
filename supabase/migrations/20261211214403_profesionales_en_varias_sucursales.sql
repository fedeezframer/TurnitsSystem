BEGIN;

ALTER TABLE public.equipo ADD COLUMN IF NOT EXISTS sucursales_ids text[];
ALTER TABLE public.equipo DROP CONSTRAINT IF EXISTS equipo_sucursales_asignadas;
ALTER TABLE public.equipo ADD CONSTRAINT equipo_sucursales_asignadas CHECK (
  sucursales_ids IS NULL OR (
    cardinality(sucursales_ids) BETWEEN 1 AND 500
    AND array_position(sucursales_ids, NULL) IS NULL
    AND coalesce(sucursal_id::text, 'principal') = ANY(sucursales_ids)
  )
);

CREATE OR REPLACE FUNCTION public.validar_sucursales_equipo()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NEW.sucursales_ids IS NOT NULL AND EXISTS (
    SELECT 1 FROM unnest(NEW.sucursales_ids) AS sede(id)
    WHERE sede.id <> 'principal' AND NOT EXISTS (
      SELECT 1 FROM sucursales s WHERE s.id::text = sede.id AND s.slug = NEW.slug AND NOT s.es_principal
    )
  ) THEN
    RAISE EXCEPTION 'Una sucursal no pertenece al negocio.';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.validar_sucursales_equipo() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_sucursales_equipo() TO service_role;

DROP TRIGGER IF EXISTS equipo_validar_sucursales ON public.equipo;
CREATE TRIGGER equipo_validar_sucursales BEFORE INSERT OR UPDATE OF sucursales_ids, slug ON public.equipo
FOR EACH ROW EXECUTE FUNCTION public.validar_sucursales_equipo();

CREATE OR REPLACE FUNCTION public.turno_guardar_sucursal() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  miembro equipo%ROWTYPE;
  dia text;
  sede text;
  habitual text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.equipo_id IS NOT DISTINCT FROM OLD.equipo_id
      THEN RETURN NEW; END IF;
  IF NEW.equipo_id IS NULL THEN
    IF TG_OP = 'INSERT' THEN NEW.sucursal_id := NULL; END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO miembro FROM equipo WHERE id = NEW.equipo_id AND slug = NEW.slug;
  IF NOT FOUND THEN RAISE EXCEPTION 'El profesional no pertenece al negocio.'; END IF;
  IF miembro.puede_configurar_horarios IS TRUE THEN
    dia := (ARRAY['domingo','lunes','martes','miercoles','jueves','viernes','sabado'])[extract(dow from NEW.fecha)::integer + 1];
    habitual := miembro.horarios -> dia ->> 'sucursal_id';
    SELECT item ->> 'sucursal_id' INTO sede
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(miembro.excepciones) = 'array' THEN miembro.excepciones ELSE '[]'::jsonb END) AS exc(item)
      WHERE item ->> 'fecha' = NEW.fecha::text AND item ->> 'type' = 'custom'
      LIMIT 1;
  END IF;
  sede := coalesce(sede, habitual);
  IF sede IS NOT NULL AND sede = ANY(coalesce(miembro.sucursales_ids, ARRAY[coalesce(miembro.sucursal_id::text, 'principal')])) THEN
    NEW.sucursal_id := nullif(sede, 'principal')::uuid;
  ELSE
    NEW.sucursal_id := miembro.sucursal_id;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS turno_sucursal_snapshot ON public.turnos;
CREATE TRIGGER turno_sucursal_snapshot BEFORE INSERT OR UPDATE OF equipo_id ON public.turnos
FOR EACH ROW EXECUTE FUNCTION public.turno_guardar_sucursal();

CREATE OR REPLACE FUNCTION public.guardar_sucursal_mapa(
 p_slug text,p_id uuid,p_principal boolean,p_nombre text,p_direccion text,p_activo boolean,
 p_admin uuid,p_miembros uuid[],p_latitud double precision,p_longitud double precision
) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$
DECLARE v_id uuid; v_sede text; v_plan usuarios%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('sucursales:'||p_slug,0));
  SELECT * INTO v_plan FROM usuarios WHERE slug=p_slug FOR UPDATE;
  IF v_plan.plan IS DISTINCT FROM 'premium' OR v_plan.activo IS NOT TRUE OR v_plan.estado_suscripcion='suspendido' OR
    (v_plan.fecha_vencimiento IS NOT NULL AND v_plan.fecha_vencimiento<=now()) THEN RAISE EXCEPTION 'Sucursales requiere Premium vigente.'; END IF;
  IF p_principal IS NULL OR p_activo IS NULL OR p_nombre IS NULL OR length(trim(p_nombre)) NOT BETWEEN 1 AND 80 OR p_direccion IS NULL OR length(p_direccion)>200 OR
    p_miembros IS NULL OR cardinality(p_miembros)>500 OR array_position(p_miembros,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Revisá los datos de la sucursal.'; END IF;
  IF NOT ((p_latitud IS NULL AND p_longitud IS NULL) OR (p_latitud IS NOT NULL AND p_longitud IS NOT NULL AND p_latitud BETWEEN -90 AND 90 AND p_longitud BETWEEN -180 AND 180)) THEN
    RAISE EXCEPTION 'Marcá una ubicación válida en el mapa.';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_miembros) x WHERE NOT EXISTS (SELECT 1 FROM equipo e WHERE e.id=x AND e.slug=p_slug AND (p_principal OR NOT e.es_dueño))) THEN
    RAISE EXCEPTION 'Todos los miembros deben pertenecer a tu equipo.';
  END IF;
  IF p_admin IS NOT NULL AND NOT(p_admin=ANY(p_miembros)) THEN RAISE EXCEPTION 'Asigná el encargado a esta sucursal.'; END IF;
  IF p_principal THEN
    SELECT id INTO v_id FROM sucursales WHERE slug=p_slug AND es_principal FOR UPDATE;
    IF v_id IS NULL THEN
      INSERT INTO sucursales(slug,nombre,direccion,activo,es_principal) VALUES(p_slug,trim(p_nombre),p_direccion,p_activo,true) RETURNING id INTO v_id;
    END IF;
  ELSIF p_id IS NOT NULL THEN
    SELECT id INTO v_id FROM sucursales WHERE slug=p_slug AND id=p_id AND NOT es_principal FOR UPDATE;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Sucursal no encontrada.'; END IF;
  ELSE
    INSERT INTO sucursales(slug,nombre,direccion,activo) VALUES(p_slug,trim(p_nombre),p_direccion,p_activo) RETURNING id INTO v_id;
  END IF;
  UPDATE sucursales SET admin_equipo_id=NULL WHERE id=v_id AND slug=p_slug;
  v_sede := CASE WHEN p_principal THEN 'principal' ELSE v_id::text END;
  -- Cada guardado modifica únicamente el vínculo con la sede editada.
  WITH asignaciones AS (
    SELECT e.id, e.sucursal_id, CASE WHEN e.id = ANY(p_miembros)
      THEN array_append(array_remove(coalesce(e.sucursales_ids, ARRAY[coalesce(e.sucursal_id::text, 'principal')]), v_sede), v_sede)
      ELSE array_remove(coalesce(e.sucursales_ids, ARRAY[coalesce(e.sucursal_id::text, 'principal')]), v_sede)
      END AS sedes
    FROM equipo e
    WHERE e.slug = p_slug AND NOT e.es_dueño
      AND (e.id = ANY(p_miembros) OR v_sede = ANY(coalesce(e.sucursales_ids, ARRAY[coalesce(e.sucursal_id::text, 'principal')])))
  )
  UPDATE equipo e
    SET sucursales_ids = CASE WHEN cardinality(a.sedes) > 0 THEN a.sedes ELSE ARRAY['principal'] END,
        sucursal_id = CASE
          WHEN e.id = p_admin THEN nullif(v_sede, 'principal')::uuid
          WHEN coalesce(a.sucursal_id::text, 'principal') = ANY(a.sedes) THEN a.sucursal_id
          ELSE nullif(a.sedes[1], 'principal')::uuid
        END
    FROM asignaciones a WHERE e.id = a.id;
  UPDATE sucursales SET nombre=trim(p_nombre),direccion=p_direccion,activo=p_activo,admin_equipo_id=p_admin,
    latitud=p_latitud,longitud=p_longitud,updated_at=now() WHERE id=v_id AND slug=p_slug;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.guardar_sucursal_mapa(text,uuid,boolean,text,text,boolean,uuid,uuid[],double precision,double precision) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_sucursal_mapa(text,uuid,boolean,text,text,boolean,uuid,uuid[],double precision,double precision) TO service_role;

CREATE OR REPLACE FUNCTION public.guardar_sucursal(
 p_slug text,p_id uuid,p_nombre text,p_direccion text,p_activo boolean,p_admin uuid,p_miembros uuid[]
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_latitud double precision; v_longitud double precision;
BEGIN
  SELECT latitud, longitud INTO v_latitud, v_longitud FROM sucursales WHERE id = p_id AND slug = p_slug;
  RETURN public.guardar_sucursal_mapa(p_slug,p_id,false,p_nombre,p_direccion,p_activo,
    p_admin,p_miembros,v_latitud,v_longitud);
END $$;

CREATE OR REPLACE FUNCTION public.sucursales_al_cambiar_plan() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF OLD.plan = 'premium' AND NEW.plan IS DISTINCT FROM 'premium' THEN
    UPDATE sucursales SET admin_equipo_id = NULL, updated_at = now() WHERE slug = NEW.slug;
    UPDATE equipo SET sucursal_id = NULL, sucursales_ids = NULL
      WHERE slug = NEW.slug AND (sucursal_id IS NOT NULL OR sucursales_ids IS NOT NULL);
  END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
