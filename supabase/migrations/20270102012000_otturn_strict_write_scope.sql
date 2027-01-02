-- QA only: serialize the strict manual-credit writer and reschedule writer
-- on the same account lock already used to guard manual credit consumption.
-- Public/online writers are NOT yet participants; see tests and rollout notes.
alter table public.creditos_manuales_consumos add column if not exists solicitud_huella text;

create table if not exists public.otturn_reprogramaciones_aplicadas (
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  solicitud_id uuid not null,
  turno_id uuid not null references public.turnos(id) on delete cascade,
  huella jsonb not null,
  created_at timestamptz not null default now(),
  primary key(usuario_id,solicitud_id)
);
alter table public.otturn_reprogramaciones_aplicadas enable row level security;
revoke all on public.otturn_reprogramaciones_aplicadas from public, anon, authenticated, service_role;
grant select,insert on public.otturn_reprogramaciones_aplicadas to service_role;

-- The caller must already own the account's credit/schedule xact lock. Same
-- professional (including owner/null legacy alias), any branch, and actual
-- reserved duration across midnight. Preserve existing overlap-count policy.
create or replace function public.turno_cupo_estricto(
  entrada public.turnos, p_capacidad integer, p_duracion_default integer, p_excluir uuid
) returns boolean language plpgsql security invoker set search_path='' as $$
declare
  v_equipo uuid := entrada.equipo_id;
  v_dueno boolean;
  v_browse_profesional uuid;
  v_dia date;
begin
  if entrada.fecha is null or entrada.hora is null or
     coalesce(entrada.duracion_reservada,0) < 1 or entrada.duracion_reservada > 1440 or
     coalesce(p_capacidad,0) < 1 then return false; end if;
  if v_equipo is not null then
    select e."es_dueño" into v_dueno from public.equipo e where e.id=v_equipo and e.slug=entrada.slug;
    if not found then return false; end if;
  end if;
  -- Match existing browse_cupo / consulta_cupo xact locks, including the
  -- legacy owner alias. Cross-midnight adjacent dates lock in fixed order.
  select id into v_browse_profesional from public.equipo
    where slug=entrada.slug and "es_dueño" is true limit 1;
  v_browse_profesional:=coalesce(v_equipo,v_browse_profesional);
  for v_dia in select entrada.fecha+i from generate_series(-1,1) i order by i loop
    perform pg_advisory_xact_lock(hashtextextended('browse-cupo:'||entrada.slug||':'||v_dia::text||':'||coalesce(v_browse_profesional::text,''),0));
  end loop;
  return (select count(*) from public.turnos t
    left join public.servicios s on s.id=t.servicio_id and s.slug=t.slug
    left join public.equipo e on e.id=t.equipo_id and e.slug=t.slug
    where t.slug=entrada.slug and t.id is distinct from p_excluir
      and t.fecha between entrada.fecha-1 and entrada.fecha+1
      and t.estado in ('confirmado','pendiente') and not coalesce(t.ausente,false)
      and (t.equipo_id is not distinct from v_equipo
         or (coalesce(v_dueno,false) and t.equipo_id is null)
         or (v_equipo is null and coalesce(e."es_dueño",false)))
      and entrada.fecha+entrada.hora < t.fecha+t.hora+make_interval(mins => coalesce(nullif(t.duracion_reservada,0),nullif(s.duracion,0),p_duracion_default,30))
      and entrada.fecha+entrada.hora+make_interval(mins => entrada.duracion_reservada) > t.fecha+t.hora
  ) < p_capacidad;
end $$;
revoke execute on function public.turno_cupo_estricto(public.turnos,integer,integer,uuid) from public,anon,authenticated;
grant execute on function public.turno_cupo_estricto(public.turnos,integer,integer,uuid) to service_role;

-- Fast retry lookup before catalog, price, credit or cash validations that
-- can legitimately change after a first successful request.
create or replace function public.consultar_reintento_turno_manual(
  p_slug text,p_solicitud uuid,p_equipo uuid,p_sucursal uuid,p_huella text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  c public.creditos_manuales_consumos; t public.turnos;
begin
  select consumo.* into c from public.creditos_manuales_consumos consumo
  join public.usuarios u on u.id=consumo.usuario_id
  where u.slug=p_slug and consumo.solicitud_id=p_solicitud;
  if not found then return jsonb_build_object('status','nuevo'); end if;
  if c.solicitud_huella is null or c.solicitud_huella is distinct from p_huella then
    return jsonb_build_object('error','solicitud_usada'); end if;
  select * into t from public.turnos where id=c.turno_id and slug=p_slug
    and equipo_id is not distinct from p_equipo and sucursal_id is not distinct from p_sucursal;
  if not found then return jsonb_build_object('error','solicitud_usada'); end if;
  return jsonb_build_object('id',t.id,'gestion_token',t.gestion_token,'repetido',true);
end $$;
revoke execute on function public.consultar_reintento_turno_manual(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.consultar_reintento_turno_manual(text,uuid,uuid,uuid,text) to service_role;

-- Scope and original snapshot are signed by API. The receipt prevents an
-- already-applied proposal from executing again, including after move-back.
create or replace function public.mover_turno_otturn(
 p_slug text,p_id uuid,p_solicitud uuid,p_original_fecha date,p_original_hora time,
 p_original_equipo uuid,p_original_sucursal uuid,p_original_estado text,p_original_servicio uuid,p_original_duracion integer,
 p_fecha date,p_hora time,p_aplicar boolean
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 u public.usuarios; t public.turnos; destino public.turnos;
 huella jsonb := jsonb_build_object('turno',p_id,'original_fecha',p_original_fecha,
  'original_hora',p_original_hora,'original_equipo',p_original_equipo,
  'original_sucursal',p_original_sucursal,'original_estado',p_original_estado,'original_servicio',p_original_servicio,'original_duracion',p_original_duracion,'fecha',p_fecha,'hora',p_hora);
 recibo public.otturn_reprogramaciones_aplicadas;
 cap integer; dur integer; s public.servicios;
begin
 select * into u from public.usuarios where slug=p_slug;
 if not found or p_solicitud is null then return jsonb_build_object('error','cambio'); end if;
 perform pg_advisory_xact_lock(hashtextextended('creditos-manuales:'||u.id::text,0));
 select * into recibo from public.otturn_reprogramaciones_aplicadas where usuario_id=u.id and solicitud_id=p_solicitud;
 if found then
   if recibo.huella is distinct from huella then return jsonb_build_object('error','cambio'); end if;
   select * into t from public.turnos where id=p_id and slug=p_slug
     and equipo_id is not distinct from p_original_equipo and sucursal_id is not distinct from p_original_sucursal;
   if not found or t.fecha<>p_fecha or t.hora<>p_hora then return jsonb_build_object('error','cambio'); end if;
   return jsonb_build_object('id',t.id,'repetido',true);
 end if;
 if not p_aplicar then return jsonb_build_object('status','nuevo'); end if;
 -- Group/member booking RPCs take the slug lock before inserts; preserve
 -- that order before acquiring the turn row and browse/consulta slot locks.
 perform pg_advisory_xact_lock(hashtextextended(p_slug,0));
 select * into t from public.turnos where id=p_id and slug=p_slug for update;
 if not found or t.fecha is distinct from p_original_fecha or t.hora is distinct from p_original_hora
    or t.equipo_id is distinct from p_original_equipo or t.sucursal_id is distinct from p_original_sucursal
    or t.servicio_id is distinct from p_original_servicio or t.duracion_reservada is distinct from p_original_duracion
    or t.estado is distinct from p_original_estado or t.estado not in ('confirmado','pendiente')
    or coalesce(t.ausente,false) or (t.fecha+t.hora) <= (now() at time zone 'America/Argentina/Buenos_Aires')
    or (p_fecha+p_hora) <= (now() at time zone 'America/Argentina/Buenos_Aires')
    or (t.fecha=p_fecha and t.hora=p_hora)
 then return jsonb_build_object('error','cambio'); end if;
 select * into s from public.servicios where slug=p_slug and id=t.servicio_id;
 dur:=coalesce(nullif(t.duracion_reservada,0),nullif(s.duracion,0),nullif(u.duracion_turno,0),30);
 cap:=coalesce(case when t.promocion->>'capacidad' ~ '^[1-9][0-9]{0,5}$' then (t.promocion->>'capacidad')::integer end,nullif(s.capacidad,0),nullif(u.capacidad_por_turno,0),1);
 destino:=t; destino.fecha:=p_fecha; destino.hora:=p_hora; destino.duracion_reservada:=dur;
 if not public.turno_cupo_estricto(destino,cap,coalesce(u.duracion_turno,30),t.id) then
   return jsonb_build_object('error','conflicto'); end if;
 update public.turnos set fecha=p_fecha,hora=p_hora where id=t.id and slug=p_slug;
 -- A branch-assignment trigger may change the branch during UPDATE; rollback
 -- rather than silently moving a proposal to another location.
 if not exists(select 1 from public.turnos where id=t.id and slug=p_slug and equipo_id is not distinct from p_original_equipo and sucursal_id is not distinct from p_original_sucursal) then
   raise exception 'Booking scope changed while rescheduling' using errcode='P0001'; end if;
 insert into public.otturn_reprogramaciones_aplicadas(usuario_id,solicitud_id,turno_id,huella) values(u.id,p_solicitud,t.id,huella);
 return jsonb_build_object('id',t.id,'repetido',false);
end $$;
revoke execute on function public.mover_turno_otturn(text,uuid,uuid,date,time,uuid,uuid,text,uuid,integer,date,time,boolean) from public,anon,authenticated;
grant execute on function public.mover_turno_otturn(text,uuid,uuid,date,time,uuid,uuid,text,uuid,integer,date,time,boolean) to service_role;

-- Keep the RPC signature and service-role-only privilege unchanged.
-- Persist the actual manual-payment metadata supplied by the backend.
create or replace function public.crear_turno_con_credito_v2(p_turno jsonb, p_comision jsonb, p_solicitud uuid,
    p_forzar boolean, p_capacidad integer, p_duracion_default integer)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
    entrada public.turnos := jsonb_populate_record(null::public.turnos, p_turno);
    comision public.turnits_comisiones := jsonb_populate_record(null::public.turnits_comisiones, p_comision);
    turno public.turnos;
    cuenta uuid;
    saldo jsonb;
    mes date;
    reintento jsonb;
begin
    select id into strict cuenta from public.usuarios where slug = entrada.slug;
    -- Defense in depth: the booking's professional belongs to this account.
    if entrada.equipo_id is not null and not exists (
        select 1 from public.equipo where id = entrada.equipo_id and slug = entrada.slug
    ) then
        return jsonb_build_object('error', 'profesional_invalido');
    end if;
    perform pg_advisory_xact_lock(hashtextextended('creditos-manuales:' || cuenta::text, 0));
    -- Exact normalized request fingerprint: retry can only return its
    -- matching original operation and cannot reveal a reassigned booking.
    reintento := public.consultar_reintento_turno_manual(entrada.slug,p_solicitud,entrada.equipo_id,entrada.sucursal_id,p_turno->>'_solicitud_huella');
    if reintento->>'status' is distinct from 'nuevo' then return reintento; end if;
    if coalesce(p_turno->>'_solicitud_huella','') !~ '^[0-9a-f]{64}$' then
        return jsonb_build_object('error','solicitud_invalida');
    end if;

    saldo := public.saldo_creditos_manuales(entrada.slug);
    if (saldo->>'incluidos')::integer > 0 then mes := (saldo->>'mes')::date;
    elsif (saldo->>'adicionales')::integer <= 0 then return jsonb_build_object('error', 'sin_creditos');
    end if;

    if not coalesce(p_forzar,false) then
        perform pg_advisory_xact_lock(hashtextextended(entrada.slug,0));
        if not public.turno_cupo_estricto(entrada,p_capacidad,p_duracion_default,null) then
          return jsonb_build_object('error','conflicto');
        end if;
    end if;

    insert into public.turnos (slug, sucursal_id, equipo_id, equipo_nombre, nombre, apellido, telefono, email, fecha, hora,
        servicio_id, servicio_nombre, duracion_reservada, precio_cobrado, monto_pagado, estado, metodo_pago,
        pago_estado, fecha_pago, tipo_cobro, porcentaje_sena, extras, monto_extras, ajuste_cobro)
    values (entrada.slug, entrada.sucursal_id, entrada.equipo_id, entrada.equipo_nombre, entrada.nombre, entrada.apellido, coalesce(entrada.telefono, ''),
        entrada.email, entrada.fecha, entrada.hora, entrada.servicio_id, entrada.servicio_nombre,
        entrada.duracion_reservada, entrada.precio_cobrado, entrada.monto_pagado, entrada.estado,
        entrada.metodo_pago, entrada.pago_estado, entrada.fecha_pago, entrada.tipo_cobro, entrada.porcentaje_sena,
        coalesce(entrada.extras, '[]'), coalesce(entrada.monto_extras, 0), entrada.ajuste_cobro)
    returning * into turno;

    if comision.importe > 0 then
        insert into public.turnits_comisiones (slug, turno_id, telefono_negocio, nombre_negocio, fecha_turno,
            servicio, metodo_pago, base_calculo, tasa, importe, periodo)
        values (turno.slug, turno.id, comision.telefono_negocio, comision.nombre_negocio, turno.fecha,
            comision.servicio, comision.metodo_pago, comision.base_calculo, comision.tasa, comision.importe, comision.periodo);
    end if;

    if turno.sucursal_id is distinct from entrada.sucursal_id then
        raise exception 'Booking scope changed while registering' using errcode='P0001';
    end if;
    insert into public.creditos_manuales_consumos (usuario_id, solicitud_id, turno_id, mes_incluido, solicitud_huella)
        values (cuenta, p_solicitud, turno.id, mes, p_turno->>'_solicitud_huella');
    return jsonb_build_object('id', turno.id, 'gestion_token', turno.gestion_token);
end;
$$;

revoke execute on function public.crear_turno_con_credito_v2(jsonb, jsonb, uuid, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.crear_turno_con_credito_v2(jsonb, jsonb, uuid, boolean, integer, integer) to service_role;
