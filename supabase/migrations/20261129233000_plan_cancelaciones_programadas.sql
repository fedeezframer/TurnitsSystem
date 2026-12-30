CREATE TABLE IF NOT EXISTS public.plan_cancelaciones_programadas (
  usuario_id uuid PRIMARY KEY REFERENCES public.usuarios(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('basico', 'premium')),
  fecha_fin date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.plan_cancelaciones_programadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_cancelaciones_programadas FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_cancelaciones_programadas TO service_role;

CREATE OR REPLACE FUNCTION public.finalizar_cancelacion_plan(p_usuario_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  baja public.plan_cancelaciones_programadas;
  cuenta public.usuarios;
BEGIN
  SELECT * INTO baja FROM public.plan_cancelaciones_programadas WHERE usuario_id = p_usuario_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO cuenta FROM public.usuarios WHERE id = p_usuario_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF cuenta.plan <> baja.plan OR cuenta.fecha_vencimiento IS DISTINCT FROM baja.fecha_fin THEN
    DELETE FROM public.plan_cancelaciones_programadas WHERE usuario_id = p_usuario_id;
    RETURN false;
  END IF;
  IF (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date <= baja.fecha_fin THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.renovaciones_automaticas WHERE usuario_id = p_usuario_id AND estado <> 'cancelled') THEN
    RETURN false;
  END IF;
  PERFORM public.reducir_plan_gratis(cuenta.id, cuenta.slug);
  DELETE FROM public.plan_cancelaciones_programadas WHERE usuario_id = p_usuario_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finalizar_cancelacion_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalizar_cancelacion_plan(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.bloquear_checkout_con_baja_programada()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.plan_cancelaciones_programadas WHERE usuario_id = NEW.usuario_id) THEN
    RAISE EXCEPTION 'La baja al vencimiento ya está programada. No se iniciará otro cobro.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bloquear_checkout_con_baja_programada BEFORE INSERT ON public.compras_planes
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_checkout_con_baja_programada();
REVOKE ALL ON FUNCTION public.bloquear_checkout_con_baja_programada() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
