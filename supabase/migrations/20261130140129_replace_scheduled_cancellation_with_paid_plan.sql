-- The existing cancellation remains in force until a replacement payment is approved.
drop trigger if exists bloquear_checkout_con_baja_programada on public.compras_planes;
drop function if exists public.bloquear_checkout_con_baja_programada();

create or replace function public.activar_compra_plan(
  p_usuario_id uuid, p_slug text, p_plan text, p_dias integer,
  p_payment_id text, p_importe numeric, p_compra_id uuid default null
) returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare
  u public.usuarios%rowtype;
  c public.compras_planes%rowtype;
  baja public.plan_cancelaciones_programadas%rowtype;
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
  select * into baja from public.plan_cancelaciones_programadas
    where usuario_id = u.id for update;
  if baja.usuario_id is not null and
     (baja.plan <> u.plan or baja.fecha_fin is distinct from u.fecha_vencimiento) then
    delete from public.plan_cancelaciones_programadas where usuario_id = u.id;
    baja.usuario_id := null;
  end if;
  if p_compra_id is not null and u.estado_suscripcion = 'activo'
     and u.fecha_vencimiento >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
     and (baja.usuario_id is not null or (u.plan = 'premium' and p_plan = 'basico')) then
    if exists(select 1 from public.compras_planes pending
              where pending.usuario_id = u.id and pending.id <> p_compra_id
                and pending.estado = 'approved' and pending.fecha_activada is null
                and pending.fecha_inicio_programada is not null) then
      raise exception 'Ya hay un cambio de plan programado';
    end if;
    inicio := case when baja.usuario_id is not null then baja.fecha_fin + 1
      else u.fecha_vencimiento end;
    insert into public.renovaciones_procesadas(payment_id,slug) values(p_payment_id,p_slug);
    update public.compras_planes set estado = 'approved', payment_id = p_payment_id,
      fecha_inicio_programada = inicio where id = p_compra_id;
    if baja.usuario_id is not null then
      delete from public.plan_cancelaciones_programadas where usuario_id = u.id;
    end if;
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
  if baja.usuario_id is not null then
    delete from public.plan_cancelaciones_programadas where usuario_id = u.id;
  end if;
  return jsonb_build_object('aplicada',true,'fecha_vencimiento',nueva,
    'miembros_eliminados',eliminados);
end $$;

revoke all on function public.activar_compra_plan(uuid,text,text,integer,text,numeric,uuid) from public, anon, authenticated;
grant execute on function public.activar_compra_plan(uuid,text,text,integer,text,numeric,uuid) to service_role;

-- Keep lock order consistent with payment activation: account, then cancellation.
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
  perform public.reducir_plan_gratis(cuenta.id, cuenta.slug);
  delete from public.plan_cancelaciones_programadas where usuario_id = p_usuario_id;
  return true;
end $$;

revoke all on function public.finalizar_cancelacion_plan(uuid) from public, anon, authenticated;
grant execute on function public.finalizar_cancelacion_plan(uuid) to service_role;
