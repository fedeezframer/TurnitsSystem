CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

CREATE OR REPLACE FUNCTION public.ejecutar_cancelaciones_planes()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  baja record;
  aplicadas integer := 0;
BEGIN
  FOR baja IN SELECT usuario_id FROM public.plan_cancelaciones_programadas
    WHERE fecha_fin < (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
  LOOP
    BEGIN
      IF public.finalizar_cancelacion_plan(baja.usuario_id) THEN aplicadas := aplicadas + 1; END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'No se pudo finalizar una baja de plan para %: %', baja.usuario_id, SQLERRM;
    END;
  END LOOP;
  RETURN aplicadas;
END $$;
REVOKE ALL ON FUNCTION public.ejecutar_cancelaciones_planes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ejecutar_cancelaciones_planes() TO service_role;

SELECT cron.schedule('turnits-plan-cancellations', '5 3 * * *', 'SELECT public.ejecutar_cancelaciones_planes()');
