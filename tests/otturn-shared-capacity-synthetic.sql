-- SYNTHETIC TEST SCHEMA ONLY. Run against a fresh disposable local PostgreSQL
-- cluster/database or an in-memory PGlite instance, not a connected Supabase.
-- Only the minimum table shape needed for the Otturn strict-write migration
-- and preexisting capacity trigger bodies is modeled. No production data.
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.usuarios(id uuid primary key default gen_random_uuid(),slug text unique not null,email text,password text,business_name text,plan text,duracion_turno integer default 30,capacidad_por_turno integer default 1);
create table public.equipo(id uuid primary key default gen_random_uuid(),slug text references usuarios(slug),nombre text,"es_dueño" boolean default false);
create table public.servicios(id uuid primary key default gen_random_uuid(),slug text references usuarios(slug),duracion integer,capacidad integer);
create table public.turnos(id uuid primary key default gen_random_uuid(),gestion_token text default gen_random_uuid()::text,slug text references usuarios(slug),sucursal_id uuid,equipo_id uuid references equipo(id),equipo_nombre text,nombre text,apellido text,telefono text,email text,fecha date,hora time,servicio_id uuid references servicios(id),servicio_nombre text,duracion_reservada integer,precio_cobrado numeric,monto_pagado numeric,estado text,metodo_pago text,pago_estado text,fecha_pago timestamptz,tipo_cobro text,porcentaje_sena numeric,extras jsonb,monto_extras numeric,ajuste_cobro jsonb,ausente boolean,promocion jsonb,browse_tipo text,presupuesto_id uuid);
create table public.creditos_manuales_consumos(usuario_id uuid references usuarios(id),solicitud_id uuid,turno_id uuid references turnos(id),mes_incluido date,primary key(usuario_id,solicitud_id));
create table public.turnits_comisiones(slug text,turno_id uuid,telefono_negocio text,nombre_negocio text,fecha_turno date,servicio text,metodo_pago text,base_calculo numeric,tasa numeric,importe numeric,periodo text);
create function public.saldo_creditos_manuales(p_slug text) returns jsonb language sql as $$select jsonb_build_object('incluidos',100-count(*),'adicionales',0,'mes',current_date) from public.creditos_manuales_consumos c join public.usuarios u on u.id=c.usuario_id where u.slug=p_slug$$;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Exact existing capacity trigger declarations, extracted from the checked-in
-- migrations 20261017_browse.sql and 20261021195814_quote_booking_foundation.sql.
CREATE OR REPLACE FUNCTION public.browse_guardar_cupo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE profesional uuid; minutos integer; inicio integer; fin integer; ocupados integer; especial boolean;
BEGIN
 IF TG_OP='UPDATE' AND OLD.browse_tipo='canje' AND OLD.estado='cancelado' AND NEW.estado IS DISTINCT FROM 'cancelado' THEN RAISE EXCEPTION 'Un canje cancelado debe reservarse de nuevo.'; END IF;
 IF NEW.estado NOT IN ('confirmado','pendiente') THEN RETURN NEW; END IF;
 SELECT id INTO profesional FROM equipo WHERE slug=NEW.slug AND "es_dueño" IS TRUE LIMIT 1;
 profesional:=coalesce(NEW.equipo_id,profesional);
 PERFORM pg_advisory_xact_lock(hashtextextended('browse-cupo:'||NEW.slug||':'||NEW.fecha::text||':'||coalesce(profesional::text,''),0));
 SELECT coalesce(NEW.duracion_reservada,duracion,30) INTO minutos FROM servicios WHERE id=NEW.servicio_id AND slug=NEW.slug;
 minutos:=coalesce(minutos,30); inicio:=extract(hour FROM NEW.hora::time)*60+extract(minute FROM NEW.hora::time); fin:=inicio+minutos;
 SELECT count(*),coalesce(bool_or(t.browse_tipo IS NOT NULL),false) INTO ocupados,especial FROM turnos t LEFT JOIN servicios s ON s.id=t.servicio_id
 WHERE t.id IS DISTINCT FROM NEW.id AND t.slug=NEW.slug AND t.fecha=NEW.fecha AND t.estado IN ('confirmado','pendiente')
 AND (t.equipo_id=profesional OR (t.equipo_id IS NULL AND profesional=(SELECT id FROM equipo WHERE slug=NEW.slug AND "es_dueño" IS TRUE LIMIT 1)))
 AND inicio < extract(hour FROM t.hora::time)*60+extract(minute FROM t.hora::time)+coalesce(t.duracion_reservada,s.duracion,30)
 AND fin > extract(hour FROM t.hora::time)*60+extract(minute FROM t.hora::time);
 IF ocupados>0 AND (NEW.browse_tipo IS NOT NULL OR especial) THEN RAISE EXCEPTION 'Ese horario ya fue reservado. Elegí otro.' USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS browse_cupo ON public.turnos;
CREATE TRIGGER browse_cupo BEFORE INSERT OR UPDATE OF fecha,hora,equipo_id,estado ON public.turnos FOR EACH ROW EXECUTE FUNCTION public.browse_guardar_cupo();

CREATE FUNCTION public.consulta_guardar_cupo() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE profesional uuid; minutos integer; inicio time;
BEGIN
 IF NEW.estado NOT IN ('confirmado','pendiente') THEN RETURN NEW; END IF;
 SELECT id INTO profesional FROM equipo WHERE slug=NEW.slug AND "es_dueño" IS TRUE LIMIT 1;
 profesional:=coalesce(NEW.equipo_id,profesional);
 PERFORM pg_advisory_xact_lock(hashtextextended('browse-cupo:'||NEW.slug||':'||NEW.fecha::text||':'||coalesce(profesional::text,''),0));
 SELECT coalesce(NEW.duracion_reservada,duracion,30) INTO minutos FROM servicios WHERE id=NEW.servicio_id AND slug=NEW.slug;
 minutos:=coalesce(minutos,30); inicio:=NEW.hora::time;
 IF EXISTS(SELECT 1 FROM turnos t LEFT JOIN servicios s ON s.id=t.servicio_id WHERE t.id IS DISTINCT FROM NEW.id AND t.slug=NEW.slug AND t.fecha=NEW.fecha AND t.estado IN ('confirmado','pendiente') AND (NEW.presupuesto_id IS NOT NULL OR t.presupuesto_id IS NOT NULL) AND (t.equipo_id=profesional OR (t.equipo_id IS NULL AND profesional=(SELECT id FROM equipo WHERE slug=NEW.slug AND "es_dueño" IS TRUE LIMIT 1))) AND inicio<t.hora::time+make_interval(mins=>coalesce(t.duracion_reservada,s.duracion,30)) AND inicio+make_interval(mins=>minutos)>t.hora::time) THEN RAISE EXCEPTION 'Ese horario ya fue reservado.'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.consulta_guardar_cupo() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consulta_guardar_cupo() TO service_role;
CREATE TRIGGER consulta_cupo BEFORE INSERT OR UPDATE OF fecha,hora,equipo_id,estado,duracion_reservada ON public.turnos FOR EACH ROW EXECUTE FUNCTION public.consulta_guardar_cupo();

alter table public.usuarios add column porcentaje_sena numeric default 30;
alter table public.equipo add column activo boolean default true;
alter table public.servicios add column activo boolean default true;
create table public.servicio_equipo(servicio_id uuid,equipo_id uuid);
create table public.pagos_pendientes(id uuid primary key default gen_random_uuid(),slug text,nombre text,apellido text,telefono text,email text,fecha date,hora text,servicio_id uuid,servicio_nombre text,equipo_id uuid,equipo_nombre text,precio_servicio numeric,metodo_pago text,monto numeric,estado text,reserva_items jsonb,consumidor_id uuid,payment_id text,browse_turno_id uuid);
alter table public.turnos add column payment_id text,add column stock_pago_id uuid references public.pagos_pendientes(id),add column consumidor_id uuid,add column comision_mp numeric,add column comision_plataforma numeric,add column moneda text default 'ARS',add column tc_elegible boolean default false,add column grupo_reserva_id uuid,add column grupo_reserva_orden integer;
create unique index on public.turnos(payment_id) where payment_id is not null;
create table public.reprogramaciones(id uuid primary key default gen_random_uuid(),slug text,turno_id uuid references public.turnos(id),estado text default 'pendiente',fecha_actual date,hora_actual text,fecha_propuesta date,hora_propuesta text,resuelto_at timestamptz);
grant all on public.servicio_equipo,public.pagos_pendientes,public.reprogramaciones to service_role;

create table public.membresias(id uuid primary key default gen_random_uuid());create table public.consumidores(id uuid primary key default gen_random_uuid()); grant all on public.membresias,public.consumidores to service_role;