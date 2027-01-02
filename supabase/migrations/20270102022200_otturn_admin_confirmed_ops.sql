-- QA only: durable idempotency for explicitly confirmed Otturn admin operations.
-- Only trusted service role can invoke; account ID/slug and exact expected row
-- snapshots are checked again inside each transaction.
create table if not exists public.otturn_admin_recibos(
 nonce uuid primary key,
 usuario_id uuid not null references public.usuarios(id) on delete cascade,
 accion text not null,
 huella text not null check(length(huella)=64),
 target_id uuid,
 resultado text not null default 'aplicado',
 created_at timestamptz not null default now()
);
alter table public.otturn_admin_recibos enable row level security;
revoke all on public.otturn_admin_recibos from public,anon,authenticated,service_role;
grant select,insert on public.otturn_admin_recibos to service_role;

-- Coordinate all existing Equipo INSERT writers, not only the Otturn RPC.
-- Same Basic cap as the current app route: titular + 2 additional rows
-- (including inactive collaborators). Owner bootstrap is unaffected.
create or replace function public.turnits_limite_equipo() returns trigger
language plpgsql security invoker set search_path='' as $$
declare v_plan text;
begin
 if new."es_dueño" is true then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended('turnits-equipo:'||new.slug,0));
 select plan::text into v_plan from public.usuarios where slug=new.slug for share;
 if v_plan is null or v_plan not in ('basico','premium') then
   raise exception 'El equipo requiere un plan Básico o Premium.' using errcode='P0001';
 end if;
 if v_plan='basico' and (select count(*) from public.equipo where slug=new.slug and "es_dueño"=false)>=2 then
   raise exception 'Límite de equipo Básico: 2 colaboradores.' using errcode='P0001';
 end if;
 return new;
end $$;
revoke all on function public.turnits_limite_equipo() from public,anon,authenticated;
grant execute on function public.turnits_limite_equipo() to service_role;
drop trigger if exists turnits_limite_equipo on public.equipo;
create trigger turnits_limite_equipo before insert on public.equipo for each row execute function public.turnits_limite_equipo();

create or replace function public.otturn_admin_estado(p_cuenta uuid,p_slug text,p_nonce uuid,p_accion text,p_huella text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare recibo public.otturn_admin_recibos;
begin
 if not exists(select 1 from public.usuarios where id=p_cuenta and slug=p_slug and activo::text='true') then
   return jsonb_build_object('error','no_autorizado'); end if;
 select * into recibo from public.otturn_admin_recibos where nonce=p_nonce;
 if not found then return jsonb_build_object('status','nuevo'); end if;
 if recibo.usuario_id<>p_cuenta or recibo.accion<>p_accion or recibo.huella<>p_huella then
   return jsonb_build_object('error','solicitud_usada'); end if;
 return jsonb_build_object('status','repetido','resultado',recibo.resultado);
end $$;
revoke all on function public.otturn_admin_estado(uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.otturn_admin_estado(uuid,text,uuid,text,text) to service_role;

create or replace function public.otturn_admin_aplicar(
 p_cuenta uuid,p_slug text,p_nonce uuid,p_accion text,p_payload jsonb,p_expected jsonb,p_huella text,p_contacto jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare u public.usuarios; m public.equipo; t public.turnos; w public.lista_espera;
 v_fecha date; v_dia text; v_excepciones jsonb; v_dia_actual jsonb; v_otros jsonb;
 v_target uuid; v_resultado text:='aplicado'; v_check jsonb; v_canal text; v_svc uuid;
begin
 if p_nonce is null or p_huella is null or p_huella !~ '^[0-9a-f]{64}$'
   or p_accion is null or p_accion not in ('bloquear_dia','desbloquear_dia','bloquear_franja','cambiar_horario_semanal',
   'pausar_profesional','activar_profesional','renombrar_profesional','crear_colaborador','agregar_lista_espera','quitar_lista_espera')
 then return jsonb_build_object('error','invalida'); end if;
 perform pg_advisory_xact_lock(hashtextextended('otturn-admin:'||p_nonce::text,0));
 v_check:=public.otturn_admin_estado(p_cuenta,p_slug,p_nonce,p_accion,p_huella);
 if v_check->>'status' is distinct from 'nuevo' then return v_check; end if;
 -- Same ordering as the team quota trigger, account key then account row.
 if p_accion='crear_colaborador' then perform pg_advisory_xact_lock(hashtextextended('turnits-equipo:'||p_slug,0)); end if;
 select * into u from public.usuarios where id=p_cuenta and slug=p_slug and activo::text='true' for update;
 if not found or u.estado_suscripcion::text='suspendido' then return jsonb_build_object('error','no_autorizado'); end if;
 if u.fecha_vencimiento is not null and (case when u.fecha_vencimiento::text ~ '^\d{4}-\d{2}-\d{2}$'
     then ((u.fecha_vencimiento::text::date+1)::timestamp at time zone 'America/Argentina/Buenos_Aires')
     else u.fecha_vencimiento::text::timestamptz end)<=now()
   then return jsonb_build_object('error','no_autorizado'); end if;

 if p_accion in ('bloquear_dia','desbloquear_dia','bloquear_franja','cambiar_horario_semanal','agregar_lista_espera') then
   v_dia:=p_payload->>'dia';
   if v_dia not in ('domingo','lunes','martes','miercoles','jueves','viernes','sabado') then return jsonb_build_object('error','invalida'); end if;
   if u.horarios is not null and jsonb_typeof(u.horarios)<>'object' then return jsonb_build_object('error','cambio'); end if;
   v_dia_actual:=coalesce(u.horarios->v_dia,'null'::jsonb);
   if v_dia_actual is distinct from p_expected->'horarioDia' then return jsonb_build_object('error','cambio'); end if;
   if p_accion='cambiar_horario_semanal' then
     if jsonb_typeof(p_payload->'nuevoHorario')<>'object' then return jsonb_build_object('error','invalida'); end if;
     update public.usuarios set horarios=jsonb_set(coalesce(horarios,'{}'::jsonb),array[v_dia],p_payload->'nuevoHorario',true)
      where id=p_cuenta and slug=p_slug;
   else
     v_fecha:=(p_payload->>'fecha')::date;
     if v_fecha is null or v_fecha<(now() at time zone 'America/Argentina/Buenos_Aires')::date
       or v_fecha>(now() at time zone 'America/Argentina/Buenos_Aires')::date+366
       or v_dia is distinct from (array['domingo','lunes','martes','miercoles','jueves','viernes','sabado'])[extract(dow from v_fecha)::integer+1]
       then return jsonb_build_object('error','fecha'); end if;
     if u.excepciones is not null and jsonb_typeof(u.excepciones)<>'array' then return jsonb_build_object('error','cambio'); end if;
     select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into v_excepciones
       from jsonb_array_elements(coalesce(u.excepciones,'[]'::jsonb)) with ordinality
       where case when jsonb_typeof(value)='string' then value#>>'{}' = v_fecha::text else value->>'fecha'=v_fecha::text end;
     if v_excepciones is distinct from p_expected->'excepcionesDia' then return jsonb_build_object('error','cambio'); end if;
     if p_accion<>'agregar_lista_espera' then
       select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into v_otros
         from jsonb_array_elements(coalesce(u.excepciones,'[]'::jsonb)) with ordinality
         where not coalesce(case when jsonb_typeof(value)='string' then value#>>'{}'=v_fecha::text else value->>'fecha'=v_fecha::text end,false);
       if p_payload->'nuevaExcepcion' is distinct from 'null'::jsonb then
         if p_payload->'nuevaExcepcion'->>'fecha' is distinct from v_fecha::text then return jsonb_build_object('error','invalida'); end if;
         v_otros:=v_otros||jsonb_build_array(p_payload->'nuevaExcepcion');
       end if;
       update public.usuarios set excepciones=v_otros where id=p_cuenta and slug=p_slug;
     end if;
   end if;
 end if;

 if p_accion in ('pausar_profesional','activar_profesional','renombrar_profesional') then
   v_target:=(p_payload->>'id')::uuid;
   select * into m from public.equipo where id=v_target and slug=p_slug for update;
   if not found or jsonb_build_object('nombre',m.nombre,'apellido',m.apellido,'activo',m.activo,'es_dueño',m."es_dueño") is distinct from p_expected then
     return jsonb_build_object('error','cambio'); end if;
   if p_accion='renombrar_profesional' then
     if char_length(trim(coalesce(p_payload->>'nombre',''))) not between 1 and 80 or char_length(coalesce(p_payload->>'apellido',''))>80 then return jsonb_build_object('error','invalida'); end if;
     update public.equipo set nombre=trim(p_payload->>'nombre'),apellido=p_payload->>'apellido' where id=v_target and slug=p_slug;
   else
     if m."es_dueño" is true then return jsonb_build_object('error','titular'); end if;
     update public.equipo set activo=(p_accion='activar_profesional') where id=v_target and slug=p_slug;
   end if;
 elsif p_accion='crear_colaborador' then
   if u.plan::text not in ('basico','premium') then return jsonb_build_object('error','plan'); end if;
   if u.plan::text='basico' and (select count(*) from public.equipo where slug=p_slug and "es_dueño"=false)>=2 then
     return jsonb_build_object('error','limite_equipo'); end if;
   if char_length(trim(coalesce(p_payload->>'nombre',''))) not between 1 and 80 or char_length(coalesce(p_payload->>'apellido',''))>80 then return jsonb_build_object('error','invalida'); end if;
   v_target:=p_nonce;
   insert into public.equipo(id,slug,nombre,apellido,color,rol,activo,"es_dueño",foto_url,login_email,login_activado,
     puede_configurar_horarios,puede_recibir_pagos_personales,puede_crear_servicios,puede_registrar_turnos_manuales,comision_por_servicio,sucursal_id)
   values(v_target,p_slug,trim(p_payload->>'nombre'),p_payload->>'apellido','#6366F1','colaborador',true,false,null,null,false,false,false,false,false,null,null);
 elsif p_accion='agregar_lista_espera' then
   if u.estado_suscripcion::text='suspendido' then return jsonb_build_object('error','no_autorizado'); end if;
   v_canal:=p_payload->>'canal';v_svc:=(p_payload->>'servicio_id')::uuid;v_target:=p_nonce;
   if v_canal not in ('email','whatsapp','ambos') or v_svc is null or p_contacto is null then return jsonb_build_object('error','invalida'); end if;
   if not exists(select 1 from public.servicios where id=v_svc and slug=p_slug and activo::text='true') then return jsonb_build_object('error','cambio'); end if;
   select * into t from public.turnos where id=(p_payload->>'fuente_id')::uuid and slug=p_slug for share;
   if not found or jsonb_build_object('nombre',t.nombre,'apellido',t.apellido,'email',t.email,'telefono',t.telefono) is distinct from p_contacto->'original' then
     return jsonb_build_object('error','cambio'); end if;
   -- Verify the normalized write values still derive from this exact row;
   -- the tool may not manufacture a contact or combine different bookings.
   if (v_canal in ('email','ambos') and (nullif(p_contacto->>'email','') is null or p_contacto->>'email' is distinct from lower(trim(t.email))))
      or (v_canal='whatsapp' and p_contacto->>'email' is not null)
      or (v_canal in ('whatsapp','ambos') and (nullif(p_contacto->>'telefono','') is null or
          p_contacto->>'telefono' is distinct from trim(regexp_replace(t.telefono,'[\s()+-]','','g'))))
      or (v_canal='email' and p_contacto->>'telefono' is not null)
      then return jsonb_build_object('error','invalida'); end if;
   if exists(select 1 from public.lista_espera where slug=p_slug and fecha::date=v_fecha and estado='pendiente'
       and (lower(trim(email))=p_contacto->>'email' or regexp_replace(telefono,'\D','','g')=regexp_replace(p_contacto->>'telefono','\D','','g')))
     then return jsonb_build_object('error','ya_en_espera'); end if;
   begin
     insert into public.lista_espera(id,slug,fecha,servicio_id,nombre,telefono,email,canal_aviso,estado)
       values(v_target,p_slug,v_fecha,v_svc,p_payload->>'nombre',p_contacto->>'telefono',p_contacto->>'email',v_canal,'pendiente');
   exception when unique_violation then return jsonb_build_object('error','ya_en_espera'); end;
 elsif p_accion='quitar_lista_espera' then
   v_target:=(p_payload->>'id')::uuid;
   select * into w from public.lista_espera where id=v_target and slug=p_slug for update;
   if not found then v_resultado:='ya_no_estaba';
   elsif w.estado<>'pendiente' or jsonb_build_object('nombre',w.nombre,'fecha',w.fecha,'servicio_id',w.servicio_id,'estado',w.estado,'canal_aviso',w.canal_aviso) is distinct from p_expected->'fila'
     or jsonb_build_object('email',w.email,'telefono',w.telefono) is distinct from p_contacto->'original' then return jsonb_build_object('error','cambio');
   else delete from public.lista_espera where id=v_target and slug=p_slug and estado='pendiente'; end if;
 end if;
 insert into public.otturn_admin_recibos(nonce,usuario_id,accion,huella,target_id,resultado) values(p_nonce,p_cuenta,p_accion,p_huella,v_target,v_resultado);
 return jsonb_build_object('status','aplicado','resultado',v_resultado);
end $$;
revoke all on function public.otturn_admin_aplicar(uuid,text,uuid,text,jsonb,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.otturn_admin_aplicar(uuid,text,uuid,text,jsonb,jsonb,text,jsonb) to service_role;
