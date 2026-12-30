-- An approved purchase for a lower paid plan keeps the current plan until its
-- paid-through date. The purchase is already settled; only access is deferred.
alter table public.compras_planes
  add column if not exists fecha_inicio_programada date;

create index if not exists compras_planes_cambios_programados_idx
  on public.compras_planes (fecha_inicio_programada)
  where estado = 'approved' and fecha_activada is null and fecha_inicio_programada is not null;

create or replace function public.activar_compra_plan(
  p_usuario_id uuid, p_slug text, p_plan text, p_dias integer,
  p_payment_id text, p_importe numeric, p_compra_id uuid default null
) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare
  u public.usuarios%rowtype;
  c public.compras_planes%rowtype;
  nueva timestamptz;
  eliminados integer;
  inicio date;
begin
  if p_plan not in ('basico','premium') or p_dias not in (30,365)
     or p_payment_id is null or p_payment_id = '' then
    raise exception 'Compra inválida';
  end if;
  select * into u from public.usuarios where id = p_usuario_id and slug = p_slug for update;
  if not found then raise exception 'Cuenta no encontrada'; end if;
  if p_compra_id is not null then
    select * into c from public.compras_planes where id = p_compra_id for update;
    if not found or c.usuario_id <> u.id or c.slug <> p_slug or c.plan <> p_plan
       or c.dias <> p_dias or c.importe <> p_importe then
      raise exception 'El pago no coincide con la compra';
    end if;
  end if;
  if exists(select 1 from public.renovaciones_procesadas where payment_id = p_payment_id) then
    if p_compra_id is not null and c.fecha_inicio_programada is not null then
      return jsonb_build_object('aplicada',false,'programada',true,
        'fecha_inicio',c.fecha_inicio_programada,
        'fecha_vencimiento',c.fecha_inicio_programada + c.dias);
    end if;
    return jsonb_build_object('aplicada',false,'fecha_vencimiento',u.fecha_vencimiento);
  end if;
  if p_compra_id is not null and (c.fecha_activada is not null
     or (c.payment_id is not null and c.payment_id <> p_payment_id)) then
    raise exception 'Compra ya utilizada con otro pago';
  end if;
  -- A lower plan is queued only when the current paid period is still valid.
  if p_compra_id is not null and u.estado_suscripcion = 'activo'
     and u.fecha_vencimiento > current_date
     and ((u.plan = 'premium' and p_plan = 'basico')) then
    if exists(select 1 from public.compras_planes pending
              where pending.usuario_id = u.id and pending.id <> p_compra_id
                and pending.estado = 'approved' and pending.fecha_activada is null
                and pending.fecha_inicio_programada is not null) then
      raise exception 'Ya hay un cambio de plan programado';
    end if;
    inicio := u.fecha_vencimiento;
    insert into public.renovaciones_procesadas(payment_id,slug) values(p_payment_id,p_slug);
    update public.compras_planes set estado = 'approved', payment_id = p_payment_id,
      fecha_inicio_programada = inicio where id = p_compra_id;
    return jsonb_build_object('aplicada',true,'programada',true,
      'fecha_inicio',inicio,'fecha_vencimiento',inicio + p_dias);
  end if;
  nueva := (case when u.plan = p_plan and u.estado_suscripcion <> 'trial'
    and u.fecha_vencimiento > now() then u.fecha_vencimiento else now() end)
    + make_interval(days => p_dias);
  insert into public.renovaciones_procesadas(payment_id,slug) values(p_payment_id,p_slug);
  eliminados := public.aplicar_limites_plan(p_slug,p_plan);
  update public.usuarios set plan = p_plan, estado_suscripcion = 'activo',
    fecha_vencimiento = nueva, premium_promo = false where id = u.id;
  if p_compra_id is not null then
    update public.compras_planes set estado = 'approved', payment_id = p_payment_id,
      fecha_activada = now() where id = p_compra_id;
  end if;
  return jsonb_build_object('aplicada',true,'fecha_vencimiento',nueva,
    'miembros_eliminados',eliminados);
end $$;

revoke all on function public.activar_compra_plan(uuid,text,text,integer,text,numeric,uuid) from public, anon, authenticated;
grant execute on function public.activar_compra_plan(uuid,text,text,integer,text,numeric,uuid) to service_role;

create or replace function public.activar_cambios_plan_programados()
returns integer language plpgsql security definer set search_path = 'public' as $$
declare
  c public.compras_planes%rowtype;
  u public.usuarios%rowtype;
  aplicados integer := 0;
begin
  for c in select * from public.compras_planes
    where estado = 'approved' and fecha_activada is null
      and fecha_inicio_programada <= current_date
    order by fecha_inicio_programada, created_at
  loop
    select * into u from public.usuarios where id = c.usuario_id and slug = c.slug for update;
    if not found then raise exception 'Cuenta de cambio programado no encontrada'; end if;
    select * into c from public.compras_planes where id = c.id for update;
    if c.estado <> 'approved' or c.fecha_activada is not null
       or c.fecha_inicio_programada > current_date then continue; end if;
    -- A later paid extension must finish before the queued downgrade starts.
    if u.fecha_vencimiento > current_date then
      update public.compras_planes set fecha_inicio_programada = u.fecha_vencimiento where id = c.id;
      continue;
    end if;
    perform public.aplicar_limites_plan(c.slug,c.plan);
    update public.usuarios set plan = c.plan, estado_suscripcion = 'activo',
      fecha_vencimiento = current_date + c.dias, premium_promo = false where id = u.id;
    update public.compras_planes set fecha_activada = now() where id = c.id;
    aplicados := aplicados + 1;
  end loop;
  return aplicados;
end $$;

revoke all on function public.activar_cambios_plan_programados() from public, anon, authenticated;
grant execute on function public.activar_cambios_plan_programados() to service_role;

select cron.schedule('turnits-paid-plan-downgrades', '0 3 * * *',
  'select public.activar_cambios_plan_programados()');
