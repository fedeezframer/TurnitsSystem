-- Shared capacity guard for all booking writers, test-only migration until
-- verified with real parallel local PostgreSQL sessions. No existing rows changed.
create or replace function public.turno_cupo_estricto(
  entrada public.turnos, p_capacidad integer, p_duracion_default integer, p_excluir uuid
) returns boolean language plpgsql security invoker set search_path='' as $$
declare
  v_equipo uuid := entrada.equipo_id;
  v_dueno boolean;

begin
  if entrada.fecha is null or entrada.hora is null or
     coalesce(entrada.duracion_reservada,0) < 1 or entrada.duracion_reservada > 1440 or
     coalesce(p_capacidad,0) < 1 then return false; end if;
  if v_equipo is not null then
    select e."es_dueño" into v_dueno from public.equipo e where e.id=v_equipo and e.slug=entrada.slug;
    if not found then return false; end if;
  end if;
  -- All capacity-affecting writers lock the business before checking.
  perform pg_advisory_xact_lock(hashtextextended(entrada.slug,0));
  return (select count(*) from public.turnos t
    left join public.servicios s on s.id=t.servicio_id and s.slug=t.slug
    left join public.equipo e on e.id=t.equipo_id and e.slug=t.slug
    where t.slug=entrada.slug and t.id is distinct from p_excluir
      and t.fecha between entrada.fecha-1 and entrada.fecha+1
      and t.estado in ('confirmado','pendiente') and not coalesce(t.ausente,false)
      and (t.equipo_id is not distinct from v_equipo
         or (coalesce(v_dueno,false) and t.equipo_id is null)
         or (v_equipo is null and coalesce(e."es_dueño",false)))
      and entrada.fecha+entrada.hora::time < t.fecha+t.hora::time+make_interval(mins => coalesce(nullif(t.duracion_reservada,0),nullif(s.duracion,0),p_duracion_default,30))
      and entrada.fecha+entrada.hora::time+make_interval(mins => entrada.duracion_reservada) > t.fecha+t.hora::time
  ) < p_capacidad;
end $$;
revoke execute on function public.turno_cupo_estricto(public.turnos,integer,integer,uuid) from public,anon,authenticated;
grant execute on function public.turno_cupo_estricto(public.turnos,integer,integer,uuid) to service_role;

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
   if not found or t.fecha<>p_fecha or t.hora::time<>p_hora then return jsonb_build_object('error','cambio'); end if;
   return jsonb_build_object('id',t.id,'repetido',true);
 end if;
 if not p_aplicar then return jsonb_build_object('status','nuevo'); end if;
 -- Match direct UPDATE ordering: existing row, then business lock.
 select * into t from public.turnos where id=p_id and slug=p_slug for update;
 if not found then return jsonb_build_object('error','cambio'); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_slug,0));
 if t.fecha is distinct from p_original_fecha or t.hora::time is distinct from p_original_hora
    or t.equipo_id is distinct from p_original_equipo or t.sucursal_id is distinct from p_original_sucursal
    or t.servicio_id is distinct from p_original_servicio or t.duracion_reservada is distinct from p_original_duracion
    or t.estado is distinct from p_original_estado or t.estado not in ('confirmado','pendiente')
    or coalesce(t.ausente,false) or (t.fecha+t.hora::time) <= (now() at time zone 'America/Argentina/Buenos_Aires')
    or (p_fecha+p_hora) <= (now() at time zone 'America/Argentina/Buenos_Aires')
    or (t.fecha=p_fecha and t.hora::time=p_hora)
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
create or replace function public.crear_turno_con_credito(p_turno jsonb, p_comision jsonb, p_solicitud uuid,
    p_forzar boolean, p_capacidad integer, p_duracion_default integer)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
    entrada public.turnos := jsonb_populate_record(null::public.turnos, p_turno);
    comision public.turnits_comisiones := jsonb_populate_record(null::public.turnits_comisiones, p_comision);
    turno public.turnos;
    cuenta uuid;
    turno_previo_id uuid;
    saldo jsonb;
    mes date;
    es_dueno boolean;
    v_force_setting text;
begin
    select id into strict cuenta from public.usuarios where slug = entrada.slug;
    -- Defense in depth: the booking's professional belongs to this account.
    if entrada.equipo_id is not null and not exists (
        select 1 from public.equipo where id = entrada.equipo_id and slug = entrada.slug
    ) then
        return jsonb_build_object('error', 'profesional_invalido');
    end if;
    perform pg_advisory_xact_lock(hashtextextended('creditos-manuales:' || cuenta::text, 0));
    select c.turno_id into turno_previo_id from public.creditos_manuales_consumos c
        where c.usuario_id = cuenta and c.solicitud_id = p_solicitud;
    if found then
        -- An idempotency key is account scoped, but must not reveal another
        -- professional's booking or management token. A reassigned/deleted
        -- booking is not a valid retry from the previous professional.
        select t.* into turno from public.turnos t
            where t.id = turno_previo_id and t.slug = entrada.slug
              and t.equipo_id is not distinct from entrada.equipo_id
            for share;
        if not found then return jsonb_build_object('error', 'solicitud_usada'); end if;
        return jsonb_build_object('id', turno.id, 'gestion_token', turno.gestion_token);
    end if;

    saldo := public.saldo_creditos_manuales(entrada.slug);
    if (saldo->>'incluidos')::integer > 0 then mes := (saldo->>'mes')::date;
    elsif (saldo->>'adicionales')::integer <= 0 then return jsonb_build_object('error', 'sin_creditos');
    end if;

    perform pg_advisory_xact_lock(hashtextextended(entrada.slug,0));
    if not coalesce(p_forzar,false) and not public.turno_cupo_estricto(entrada,p_capacidad,p_duracion_default,null) then
        return jsonb_build_object('error','conflicto');
    end if;

    -- Only this service RPC may bypass the generic capacity rule; legacy
    -- Browse/consulta exclusivity is still enforced by their own triggers.
    v_force_setting:=current_setting('turnits.manual_cupo_forzado',true);
    if coalesce(p_forzar,false) then
      perform set_config('turnits.manual_cupo_forzado',
        jsonb_build_array(entrada.slug,entrada.fecha,entrada.hora::time,entrada.equipo_id)::text,true);
    end if;
    insert into public.turnos (slug, equipo_id, equipo_nombre, nombre, apellido, telefono, email, fecha, hora,
        servicio_id, servicio_nombre, duracion_reservada, precio_cobrado, monto_pagado, estado, metodo_pago,
        pago_estado, fecha_pago, tipo_cobro, porcentaje_sena, extras, monto_extras, ajuste_cobro)
    values (entrada.slug, entrada.equipo_id, entrada.equipo_nombre, entrada.nombre, entrada.apellido, coalesce(entrada.telefono, ''),
        entrada.email, entrada.fecha, entrada.hora, entrada.servicio_id, entrada.servicio_nombre,
        entrada.duracion_reservada, entrada.precio_cobrado, entrada.monto_pagado, entrada.estado,
        entrada.metodo_pago, entrada.pago_estado, entrada.fecha_pago, entrada.tipo_cobro, entrada.porcentaje_sena,
        coalesce(entrada.extras, '[]'), coalesce(entrada.monto_extras, 0), entrada.ajuste_cobro)
    returning * into turno;
    perform set_config('turnits.manual_cupo_forzado',coalesce(v_force_setting,''),true);

    if comision.importe > 0 then
        insert into public.turnits_comisiones (slug, turno_id, telefono_negocio, nombre_negocio, fecha_turno,
            servicio, metodo_pago, base_calculo, tasa, importe, periodo)
        values (turno.slug, turno.id, comision.telefono_negocio, comision.nombre_negocio, turno.fecha,
            comision.servicio, comision.metodo_pago, comision.base_calculo, comision.tasa, comision.importe, comision.periodo);
    end if;

    insert into public.creditos_manuales_consumos (usuario_id, solicitud_id, turno_id, mes_incluido)
        values (cuenta, p_solicitud, turno.id, mes);
    return jsonb_build_object('id', turno.id, 'gestion_token', turno.gestion_token);
end;
$$;

revoke execute on function public.crear_turno_con_credito(jsonb, jsonb, uuid, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.crear_turno_con_credito(jsonb, jsonb, uuid, boolean, integer, integer) to service_role;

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
    v_force_setting text;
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

    perform pg_advisory_xact_lock(hashtextextended(entrada.slug,0));
    if not coalesce(p_forzar,false) then
        if not public.turno_cupo_estricto(entrada,p_capacidad,p_duracion_default,null) then
          return jsonb_build_object('error','conflicto');
        end if;
    end if;

    -- Only this service RPC may bypass the generic capacity rule; legacy
    -- Browse/consulta exclusivity is still enforced by their own triggers.
    v_force_setting:=current_setting('turnits.manual_cupo_forzado',true);
    if coalesce(p_forzar,false) then
      perform set_config('turnits.manual_cupo_forzado',
        jsonb_build_array(entrada.slug,entrada.fecha,entrada.hora::time,entrada.equipo_id)::text,true);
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
    perform set_config('turnits.manual_cupo_forzado',coalesce(v_force_setting,''),true);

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

-- Lock-order compatibility: these preexisting writer RPCs acquire other
-- advisory/row locks before INSERT. Take the same business lock first.
do $patch$
declare def text; old text; replacement text;
begin
 if to_regprocedure('public.consulta_reservar_manual(text,uuid)') is not null then
   def:=pg_get_functiondef('public.consulta_reservar_manual(text,uuid)'::regprocedure);
   old:='PERFORM pg_advisory_xact_lock(hashtextextended(''browse-cupo:''||p_slug||'':''||presupuesto.fecha::text||'':''||profesional.id::text,0));';
   replacement:='PERFORM pg_advisory_xact_lock(hashtextextended(p_slug,0));'||chr(10)||old;
   if strpos(def,old)=0 then raise exception 'Expected consulta lock not found'; end if;
   execute replace(def,old,replacement);
 end if;
 if to_regprocedure('public.browse_reservar(uuid,text,uuid,uuid,date,time,uuid,uuid,numeric,timestamptz)') is not null then
   def:=pg_get_functiondef('public.browse_reservar(uuid,text,uuid,uuid,date,time,uuid,uuid,numeric,timestamptz)'::regprocedure);
   old:='SELECT * INTO c FROM consumidores WHERE id=p_consumidor';
   replacement:='PERFORM pg_advisory_xact_lock(hashtextextended(p_slug,0));'||chr(10)||old;
   if strpos(def,old)=0 then raise exception 'Expected browse lock location not found'; end if;
   execute replace(def,old,replacement);
 end if;
end $patch$;

create or replace function public.turnits_guardar_cupo_compartido() returns trigger
language plpgsql security invoker set search_path='' as $$
declare candidato public.turnos; servicio public.servicios; cuenta public.usuarios; capacidad integer; duracion integer;
begin
 if new.estado not in ('confirmado','pendiente') or coalesce(new.ausente,false) then return new; end if;
 -- Existing group RPCs already own this lock. Direct writers acquire it
 -- before the existing browse/consulta triggers, which sort after "aaa".
 perform pg_advisory_xact_lock(hashtextextended(new.slug,0));
 -- Confirmation of an existing hold occupies exactly the same resource.
 -- Do not reject payment/status edits on deliberately overbooked old rows.
 if tg_op='UPDATE' and old.estado in ('confirmado','pendiente') and not coalesce(old.ausente,false)
    and old.slug is not distinct from new.slug and old.fecha is not distinct from new.fecha
    and old.hora::time is not distinct from new.hora::time and old.equipo_id is not distinct from new.equipo_id
    and old.servicio_id is not distinct from new.servicio_id and old.duracion_reservada is not distinct from new.duracion_reservada
    and old.promocion is not distinct from new.promocion then return new; end if;

 -- Private service RPC explicitly requests manual override, scoped only to
 -- its exact INSERT. Never bypass the existing Browse/consulta exclusivity.
 if tg_op='INSERT' and current_user='service_role' and
    current_setting('turnits.manual_cupo_forzado',true)=
    jsonb_build_array(new.slug,new.fecha,new.hora::time,new.equipo_id)::text then return new; end if;
 select * into cuenta from public.usuarios where slug=new.slug;
 if not found then raise exception 'Negocio no disponible'; end if;
 select * into servicio from public.servicios where id=new.servicio_id and slug=new.slug;
 candidato:=new;
 duracion:=coalesce(nullif(new.duracion_reservada,0),nullif(servicio.duracion,0),nullif(cuenta.duracion_turno,0),30);
 capacidad:=coalesce(case when new.promocion->>'capacidad' ~ '^[1-9][0-9]{0,5}$' then (new.promocion->>'capacidad')::integer end,
   nullif(servicio.capacidad,0),nullif(cuenta.capacidad_por_turno,0),1);
 candidato.duracion_reservada:=duracion;
 -- Persist the effective duration for ordinary reservations too; later
 -- edits to the service must not silently move an existing occupied range.
 if new.duracion_reservada is null or new.duracion_reservada=0 then new.duracion_reservada:=duracion; end if;
 if not public.turno_cupo_estricto(candidato,capacidad,coalesce(cuenta.duracion_turno,30),new.id) then
   raise exception 'Ese horario ya fue reservado. Elegí otro.' using errcode='P0001',detail='TURNITS_CUPO_AGOTADO';
 end if;
 return new;
end $$;
revoke all on function public.turnits_guardar_cupo_compartido() from public,anon,authenticated;
grant execute on function public.turnits_guardar_cupo_compartido() to service_role;
drop trigger if exists aaa_turnits_cupo on public.turnos;
create trigger aaa_turnits_cupo before insert or update of slug,fecha,hora,equipo_id,estado,ausente,servicio_id,duracion_reservada,promocion
on public.turnos for each row execute function public.turnits_guardar_cupo_compartido();

-- Existing admin-facing reprogramming request and appointment update become
-- one transaction. The API has already checked verified role, branch and
-- working hours; the DB rechecks actual scope, original snapshot and capacity.
create or replace function public.resolver_reprogramacion_segura(p_slug text,p_id uuid,p_accion text,p_equipo uuid,p_sucursal uuid,p_estado text,p_servicio uuid,p_duracion integer) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare solicitud public.reprogramaciones; t public.turnos; resultado text;
begin
 if p_accion not in ('aprobar','rechazar') then return jsonb_build_object('error','invalida'); end if;
 select * into solicitud from public.reprogramaciones where id=p_id and slug=p_slug for update;
 if not found then return jsonb_build_object('error','cambio'); end if;
 select * into t from public.turnos where id=solicitud.turno_id and slug=p_slug for update;
 if not found or t.equipo_id is distinct from p_equipo or t.sucursal_id is distinct from p_sucursal
  then return jsonb_build_object('error','cambio'); end if;
 resultado:=case when p_accion='aprobar' then 'aprobada' else 'rechazada' end;
 if solicitud.estado=resultado then return jsonb_build_object('estado',resultado,'repetido',true); end if;
 if solicitud.estado<>'pendiente' then return jsonb_build_object('error','cambio'); end if;
 if p_accion='aprobar' then
   if t.estado is distinct from p_estado or t.estado not in ('confirmado','pendiente') or coalesce(t.ausente,false)
     or t.servicio_id is distinct from p_servicio or t.duracion_reservada is distinct from p_duracion
     or t.fecha is distinct from solicitud.fecha_actual::date or t.hora::time is distinct from solicitud.hora_actual::time
     or (t.fecha+t.hora::time) <= (now() at time zone 'America/Argentina/Buenos_Aires')
     or (solicitud.fecha_propuesta::date+solicitud.hora_propuesta::time) <= (now() at time zone 'America/Argentina/Buenos_Aires')
   then return jsonb_build_object('error','cambio'); end if;
   -- Shared BEFORE trigger takes business lock and checks duration/capacity.
   update public.turnos set fecha=solicitud.fecha_propuesta::date,hora=solicitud.hora_propuesta::time where id=t.id and slug=p_slug;
   if not exists(select 1 from public.turnos where id=t.id and slug=p_slug and equipo_id is not distinct from p_equipo and sucursal_id is not distinct from p_sucursal)
     then raise exception 'Booking scope changed while rescheduling' using errcode='P0001'; end if;
 end if;
 update public.reprogramaciones set estado=resultado,resuelto_at=now() where id=p_id and slug=p_slug;
 return jsonb_build_object('estado',resultado,'repetido',false);
end $$;
revoke all on function public.resolver_reprogramacion_segura(text,uuid,text,uuid,uuid,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.resolver_reprogramacion_segura(text,uuid,text,uuid,uuid,text,uuid,integer) to service_role;

-- Approved funds that cannot produce a booking are retained as a durable,
-- idempotent review record, not as a fake appointment or cash entry.
create table if not exists public.pagos_reserva_revision (
 payment_id text primary key,
 slug text not null,
 pending_id uuid,
 importe numeric not null check(importe>=0),
 moneda text not null,
 origen text not null check(origen in ('turno','grupo','offer')),
 motivo text not null,
 fecha date,
 hora time,
 equipo_id uuid,
 estado_pago text not null default 'aprobado' check(estado_pago in ('aprobado','reembolsado','contracargo')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists idx_pagos_reserva_revision_pending on public.pagos_reserva_revision(pending_id) where pending_id is not null;
alter table public.pagos_reserva_revision enable row level security;
revoke all on public.pagos_reserva_revision from public,anon,authenticated,service_role;
grant select,insert,update on public.pagos_reserva_revision to service_role;

-- Canonical checkout payment is committed under the same pending-row lock
-- as the first approved booking or review, not in a later JS callback.
create or replace function public.marcar_checkout_pago_reserva(p_pending_id uuid,p_slug text,p_payment_id text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if p_pending_id is null then return; end if;
 update public.pagos_pendientes set estado='aprobado',payment_id=p_payment_id
 where id=p_pending_id and slug=p_slug and estado is distinct from 'aprobado';
end $$;
revoke all on function public.marcar_checkout_pago_reserva(uuid,text,text) from public,anon,authenticated;
grant execute on function public.marcar_checkout_pago_reserva(uuid,text,text) to service_role;

create or replace function public.registrar_pago_reserva_revision(
 p_slug text,p_payment_id text,p_pending_id uuid,p_importe numeric,p_moneda text,p_origen text,p_motivo text,p_fecha date,p_hora time,p_equipo uuid
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare existente public.pagos_reserva_revision; t public.turnos;
begin
 if p_payment_id is null or p_payment_id='' or p_slug is null or p_slug='' or p_importe is null
   or p_importe<0 or p_moneda is null or p_moneda='' then raise exception 'Pago de reserva inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended('turnits-reserva-payment:'||p_payment_id,0));
 select * into t from public.turnos where payment_id=p_payment_id;
 if found then
   if t.slug<>p_slug then raise exception 'Pago de otro negocio'; end if;
   if p_pending_id is not null and (t.stock_pago_id=p_pending_id or t.grupo_reserva_id=p_pending_id
      or exists(select 1 from public.pagos_pendientes where id=p_pending_id and slug=p_slug and payment_id=p_payment_id)) then
     perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id);
   end if;
   return jsonb_build_object('status','duplicate','id',t.id);
 end if;
 if p_pending_id is not null then
   perform 1 from public.pagos_pendientes where id=p_pending_id and slug=p_slug for update;
 end if;
 insert into public.pagos_reserva_revision(payment_id,slug,pending_id,importe,moneda,origen,motivo,fecha,hora,equipo_id)
 values(p_payment_id,p_slug,p_pending_id,p_importe,p_moneda,p_origen,p_motivo,p_fecha,p_hora,p_equipo)
 on conflict(payment_id) do nothing;
 select * into strict existente from public.pagos_reserva_revision where payment_id=p_payment_id;
 if existente.slug<>p_slug or existente.importe<>p_importe or existente.moneda<>p_moneda then
   raise exception 'El pago no coincide con la revisión existente'; end if;
 perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id);
 return jsonb_build_object('status','review','motivo',existente.motivo,'estado_pago',existente.estado_pago);
end $$;
revoke all on function public.registrar_pago_reserva_revision(text,text,uuid,numeric,text,text,text,date,time,uuid) from public,anon,authenticated;
grant execute on function public.registrar_pago_reserva_revision(text,text,uuid,numeric,text,text,text,date,time,uuid) to service_role;

create or replace function public.confirmar_pago_turno_seguro(p_turno jsonb,p_pending_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare e public.turnos:=jsonb_populate_record(null::public.turnos,p_turno);
 t public.turnos; parent public.pagos_pendientes; revision public.pagos_reserva_revision; error_text text;
begin
 if e.payment_id is null or e.payment_id='' or e.pago_estado<>'aprobado' or e.estado<>'confirmado' or e.metodo_pago<>'mercadopago'
   or e.monto_pagado is null or e.monto_pagado<0 then raise exception 'Pago de reserva inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended('turnits-reserva-payment:'||e.payment_id,0));
 select * into t from public.turnos where payment_id=e.payment_id;
 if found then
   if t.slug<>e.slug then raise exception 'Pago de otro negocio'; end if;
   if p_pending_id is not null and (t.stock_pago_id=p_pending_id
      or exists(select 1 from public.pagos_pendientes where id=p_pending_id and slug=e.slug and payment_id=e.payment_id)) then
     perform public.marcar_checkout_pago_reserva(p_pending_id,e.slug,e.payment_id);
   end if;
   return jsonb_build_object('status','duplicate','id',t.id);
 end if;
 select * into revision from public.pagos_reserva_revision where payment_id=e.payment_id;
 if found then
   if revision.slug<>e.slug or revision.importe<>e.monto_pagado or revision.moneda<>coalesce(e.moneda,'ARS') then raise exception 'Pago no coincide'; end if;
   if revision.pending_id=p_pending_id then perform public.marcar_checkout_pago_reserva(p_pending_id,e.slug,e.payment_id); end if;
   return jsonb_build_object('status','review','motivo',revision.motivo,'estado_pago',revision.estado_pago);
 end if;
 if not exists(select 1 from public.usuarios where slug=e.slug) then
   return public.registrar_pago_reserva_revision(e.slug,e.payment_id,p_pending_id,e.monto_pagado,coalesce(e.moneda,'ARS'),'turno','negocio_no_disponible',e.fecha,e.hora::time,e.equipo_id);
 end if;
 if p_pending_id is not null then
   -- One checkout may be charged twice by the gateway. Distinct payment IDs
   -- can never create two bookings for that same checkout, even at capacity>1.
   select * into parent from public.pagos_pendientes where id=p_pending_id for update;
   if not found then
     return public.registrar_pago_reserva_revision(e.slug,e.payment_id,p_pending_id,e.monto_pagado,coalesce(e.moneda,'ARS'),'turno','checkout_no_disponible',e.fecha,e.hora::time,e.equipo_id);
   end if;
   if parent.slug<>e.slug or abs(parent.monto-e.monto_pagado)>.005 then raise exception 'Pago del checkout no coincide'; end if;
   e.stock_pago_id:=p_pending_id;
   if (parent.estado='aprobado' and parent.payment_id is not null and parent.payment_id<>e.payment_id)
      or exists(select 1 from public.turnos where slug=e.slug and
      (stock_pago_id=p_pending_id or payment_id=parent.payment_id) and payment_id is distinct from e.payment_id)
      or exists(select 1 from public.pagos_reserva_revision where pending_id=p_pending_id and payment_id<>e.payment_id)
   then return public.registrar_pago_reserva_revision(e.slug,e.payment_id,p_pending_id,e.monto_pagado,coalesce(e.moneda,'ARS'),'turno','checkout_ya_procesado',e.fecha,e.hora::time,e.equipo_id); end if;
 end if;
 begin
   insert into public.turnos(slug,nombre,apellido,telefono,email,fecha,hora,servicio_id,servicio_nombre,equipo_id,equipo_nombre,
    promocion,duracion_reservada,precio_cobrado,monto_pagado,extras,stock_pago_id,monto_extras,porcentaje_sena,tipo_cobro,
    metodo_pago,pago_estado,fecha_pago,comision_mp,comision_plataforma,moneda,estado,payment_id,consumidor_id,tc_elegible)
   values(e.slug,e.nombre,e.apellido,e.telefono,e.email,e.fecha,e.hora,e.servicio_id,e.servicio_nombre,e.equipo_id,e.equipo_nombre,
    e.promocion,e.duracion_reservada,e.precio_cobrado,e.monto_pagado,coalesce(e.extras,'[]'),e.stock_pago_id,coalesce(e.monto_extras,0),
    e.porcentaje_sena,e.tipo_cobro,e.metodo_pago,e.pago_estado,e.fecha_pago,e.comision_mp,e.comision_plataforma,coalesce(e.moneda,'ARS'),
    e.estado,e.payment_id,e.consumidor_id,coalesce(e.tc_elegible,true)) returning * into t;
 exception when foreign_key_violation then
   return public.registrar_pago_reserva_revision(e.slug,e.payment_id,p_pending_id,e.monto_pagado,coalesce(e.moneda,'ARS'),'turno','recurso_no_disponible',e.fecha,e.hora::time,e.equipo_id);
 when raise_exception then
   get stacked diagnostics error_text=message_text;
   if error_text not in ('TURNITS_CUPO_AGOTADO','Ese horario ya fue reservado.','Ese horario ya fue reservado. Elegí otro.') then raise; end if;
   return public.registrar_pago_reserva_revision(e.slug,e.payment_id,p_pending_id,e.monto_pagado,coalesce(e.moneda,'ARS'),'turno','cupo_agotado',e.fecha,e.hora::time,e.equipo_id);
 end;
 perform public.marcar_checkout_pago_reserva(p_pending_id,e.slug,e.payment_id);
 return jsonb_build_object('status','inserted','id',t.id,'gestion_token',t.gestion_token);
end $$;
revoke all on function public.confirmar_pago_turno_seguro(jsonb,uuid) from public,anon,authenticated;
grant execute on function public.confirmar_pago_turno_seguro(jsonb,uuid) to service_role;

create or replace function public.confirmar_reserva_grupo_pago_seguro(p_pending_id uuid,p_slug text,p_payment_id text,p_importe numeric,p_moneda text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare parent public.pagos_pendientes; revision public.pagos_reserva_revision; t public.turnos; ids uuid[]; error_text text;
begin
 if p_payment_id is null or p_payment_id='' then raise exception 'Pago de grupo inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended('turnits-reserva-payment:'||p_payment_id,0));
 select * into t from public.turnos where payment_id=p_payment_id;
 if found then
   if t.slug<>p_slug or t.grupo_reserva_id is distinct from p_pending_id then raise exception 'Pago de otro grupo'; end if;
   perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id);
   return jsonb_build_object('status','duplicate','id',t.id);
 end if;
 select * into revision from public.pagos_reserva_revision where payment_id=p_payment_id;
 if found then
   if revision.slug<>p_slug or revision.importe<>p_importe or revision.moneda<>p_moneda then raise exception 'Pago no coincide'; end if;
   if revision.pending_id=p_pending_id then perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id); end if;
   return jsonb_build_object('status','review','motivo',revision.motivo,'estado_pago',revision.estado_pago);
 end if;
 select * into parent from public.pagos_pendientes where id=p_pending_id for update;
 if not found then return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'grupo','carrito_no_disponible',null,null,null); end if;
 if parent.slug<>p_slug or abs(parent.monto-p_importe)>.005 then raise exception 'El pago del grupo no coincide'; end if;
 if (parent.estado='aprobado' and parent.payment_id is not null and parent.payment_id<>p_payment_id)
    or exists(select 1 from public.turnos where grupo_reserva_id=p_pending_id)
    or exists(select 1 from public.pagos_reserva_revision where pending_id=p_pending_id and payment_id<>p_payment_id) then
   return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'grupo','grupo_ya_confirmado',null,null,null);
 end if;
 begin
   ids:=public.confirmar_reserva_grupo(p_pending_id,p_payment_id,true);
 exception when raise_exception then
   get stacked diagnostics error_text=message_text;
   -- Existing group RPC raises domain conflicts as P0001. The failed
   -- subtransaction rolls back every child/ticket/stock mutation.
   return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'grupo','grupo_requiere_revision',null,null,null);
 end;
 if coalesce(cardinality(ids),0)=0 then raise exception 'Confirmación de grupo sin turnos'; end if;
 perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id);
 return jsonb_build_object('status','inserted','ids',to_jsonb(ids));
end $$;
revoke all on function public.confirmar_reserva_grupo_pago_seguro(uuid,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public.confirmar_reserva_grupo_pago_seguro(uuid,text,text,numeric,text) to service_role;

create or replace function public.confirmar_pago_offer_seguro(p_slug text,p_turno_id uuid,p_consumidor uuid,p_pending_id uuid,p_payment_id text,p_importe numeric,p_moneda text,p_fee_mp numeric,p_fee_plataforma numeric) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare t public.turnos; parent public.pagos_pendientes; revision public.pagos_reserva_revision; error_text text;
begin
 if p_payment_id is null or p_payment_id='' then raise exception 'Pago Offer inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended('turnits-reserva-payment:'||p_payment_id,0));
 select * into t from public.turnos where payment_id=p_payment_id;
 if found then
   if t.slug<>p_slug or t.id<>p_turno_id then raise exception 'Pago de otra Offer'; end if;
   if p_pending_id is not null and exists(select 1 from public.pagos_pendientes where id=p_pending_id and slug=p_slug
     and (payment_id=p_payment_id or browse_turno_id=t.id)) then
     perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id);
   end if;
   return jsonb_build_object('status','duplicate','id',t.id);
 end if;
 select * into revision from public.pagos_reserva_revision where payment_id=p_payment_id;
 if found then
   if revision.slug<>p_slug or revision.importe<>p_importe or revision.moneda<>p_moneda then raise exception 'Pago no coincide'; end if;
   if revision.pending_id=p_pending_id then perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id); end if;
   return jsonb_build_object('status','review','motivo',revision.motivo,'estado_pago',revision.estado_pago);
 end if;
 if p_pending_id is not null then
   select * into parent from public.pagos_pendientes where id=p_pending_id for update;
   if not found then return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'offer','checkout_no_disponible',null,null,null); end if;
   if parent.slug<>p_slug or abs(parent.monto-p_importe)>.005 then raise exception 'Pago Offer no coincide'; end if;
   if (parent.estado='aprobado' and parent.payment_id is not null and parent.payment_id<>p_payment_id)
      or exists(select 1 from public.pagos_reserva_revision where pending_id=p_pending_id and payment_id<>p_payment_id)
   then return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'offer','checkout_ya_procesado',null,null,null); end if;
 end if;
 select * into t from public.turnos where id=p_turno_id and slug=p_slug and browse_tipo='offer' for update;
 if not found then return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'offer','offer_no_disponible',null,null,null); end if;
 if t.consumidor_id is distinct from p_consumidor or abs(t.precio_cobrado-p_importe)>.005 then raise exception 'Pago Offer no coincide'; end if;
 if t.estado<>'pendiente' then
   return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'offer','offer_no_vigente',t.fecha,t.hora::time,t.equipo_id);
 end if;
 begin
   update public.turnos set estado='confirmado',pago_estado='aprobado',monto_pagado=p_importe,payment_id=p_payment_id,
     fecha_pago=now(),comision_mp=p_fee_mp,comision_plataforma=p_fee_plataforma where id=t.id and slug=p_slug returning * into t;
 exception when raise_exception then
   get stacked diagnostics error_text=message_text;
   if error_text not in ('TURNITS_CUPO_AGOTADO','Ese horario ya fue reservado.','Ese horario ya fue reservado. Elegí otro.') then raise; end if;
   return public.registrar_pago_reserva_revision(p_slug,p_payment_id,p_pending_id,p_importe,p_moneda,'offer','cupo_agotado',t.fecha,t.hora::time,t.equipo_id);
 end;
 perform public.marcar_checkout_pago_reserva(p_pending_id,p_slug,p_payment_id);
 return jsonb_build_object('status','inserted','id',t.id,'gestion_token',t.gestion_token);
end $$;
revoke all on function public.confirmar_pago_offer_seguro(text,uuid,uuid,uuid,text,numeric,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.confirmar_pago_offer_seguro(text,uuid,uuid,uuid,text,numeric,text,numeric,numeric) to service_role;
