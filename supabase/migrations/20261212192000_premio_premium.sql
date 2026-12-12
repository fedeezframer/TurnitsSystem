begin;
create table public.premios_basico_pendientes (
  usuario_id uuid primary key references public.usuarios(id) on delete cascade,
  dias integer not null check (dias > 0),
  reservado_at timestamptz not null default now()
);
alter table public.premios_basico_pendientes enable row level security;
revoke all on public.premios_basico_pendientes from public,anon,authenticated;
grant select on public.premios_basico_pendientes to service_role;

-- La marca registra la adjudicación. La reserva se consume sólo al activar Básico.
create function public.adjudicar_referido(p_slug text,p_dias integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.usuarios%rowtype;
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  fin date;
begin
  if p_dias is null or p_dias < 1 then raise exception 'Duración inválida'; end if;
  select * into u from public.usuarios where slug=p_slug for update;
  if not found then return null; end if;
  update public.referidos set premio_entregado_at=now()
    where invitado_slug=p_slug and premio_entregado_at is null;
  if not found then return null; end if;
  if u.plan='premium' then
    insert into public.premios_basico_pendientes(usuario_id,dias) values(u.id,p_dias);
    return jsonb_build_object('reservado',true);
  end if;
  fin := greatest(hoy,u.fecha_vencimiento::date) + p_dias;
  update public.usuarios set plan='basico',fecha_vencimiento=fin,
    estado_suscripcion=case when u.plan='basico' and u.estado_suscripcion='trial' then 'trial' else 'activo' end,
    premium_promo=case when u.plan='basico' then u.premium_promo else true end
    where id=u.id;
  return jsonb_build_object('reservado',false,'fecha',fin);
end $$;

create function public.canjear_basico_referido(p_usuario_id uuid,p_verificar boolean default false)
returns date language plpgsql security definer set search_path = '' as $$
declare
  u public.usuarios%rowtype;
  dias_regalo integer;
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  fin date;
begin
  select * into u from public.usuarios where id=p_usuario_id for update;
  if not found or (u.plan <> 'gratis' and (u.fecha_vencimiento is null or u.fecha_vencimiento >= hoy)) then
    raise exception 'Tu plan sigue vigente. El premio queda guardado.';
  end if;
  select dias into dias_regalo from public.premios_basico_pendientes where usuario_id=u.id for update;
  if not found then raise exception 'No tenés un premio pendiente.'; end if;
  if exists(select 1 from public.compras_planes where usuario_id=u.id and
      (estado in ('nuevo','procesando','pending','unknown') or (estado='approved' and fecha_activada is null))) then
    raise exception 'Hay una compra en curso. Resolvela antes de canjear el premio.';
  end if;
  fin := hoy + dias_regalo - 1;
  if p_verificar then return fin; end if;
  if exists(select 1 from public.renovaciones_automaticas where usuario_id=u.id and estado <> 'cancelled') then
    raise exception 'Hay una renovación activa. Volvé a revisar tu plan.';
  end if;
  perform public.aplicar_limites_plan(u.slug,'basico');
  update public.usuarios set plan='basico', estado_suscripcion='activo',fecha_vencimiento=fin,premium_promo=true where id=u.id;
  delete from public.premios_basico_pendientes where usuario_id=u.id;
  delete from public.plan_cancelaciones_programadas where usuario_id=u.id;
  return fin;
end $$;
revoke all on function public.adjudicar_referido(text,integer),public.canjear_basico_referido(uuid,boolean) from public,anon,authenticated;
grant execute on function public.adjudicar_referido(text,integer),public.canjear_basico_referido(uuid,boolean) to service_role;
create or replace function public.finalizar_cancelacion_plan(p_usuario_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  baja public.plan_cancelaciones_programadas%rowtype;
  cuenta public.usuarios%rowtype;
begin
  select * into cuenta from public.usuarios where id = p_usuario_id for update;
  if not found then return false; end if;
  select * into baja from public.plan_cancelaciones_programadas
    where usuario_id = p_usuario_id for update;
  if not found then return false; end if;
  if cuenta.plan <> baja.plan or cuenta.fecha_vencimiento is distinct from baja.fecha_fin then
    delete from public.plan_cancelaciones_programadas where usuario_id = p_usuario_id;
    return false;
  end if;
  if (now() at time zone 'America/Argentina/Buenos_Aires')::date <= baja.fecha_fin then return false; end if;
  if exists(select 1 from public.renovaciones_automaticas
            where usuario_id = p_usuario_id and estado <> 'cancelled') then return false; end if;
  if exists(select 1 from public.premios_basico_pendientes where usuario_id=cuenta.id) then
    perform public.canjear_basico_referido(cuenta.id,false);
    return true;
  end if;
  perform public.reducir_plan_gratis(cuenta.id, cuenta.slug);
  delete from public.plan_cancelaciones_programadas where usuario_id = p_usuario_id;
  return true;
end $$;

revoke all on function public.finalizar_cancelacion_plan(uuid) from public, anon, authenticated;
grant execute on function public.finalizar_cancelacion_plan(uuid) to service_role;

notify pgrst, 'reload schema'; commit;
