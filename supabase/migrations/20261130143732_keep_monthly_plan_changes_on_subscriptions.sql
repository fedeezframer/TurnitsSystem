-- A monthly replacement authorized in Mercado Pago starts billing after the
-- current paid period. Keep a pending cancellation until the first charge is
-- approved; then remove it in the same transaction as the plan change.
create or replace function public.preparar_renovacion_automatica(
  p_usuario uuid, p_plan text, p_importe numeric, p_acepta_reduccion boolean
) returns jsonb language plpgsql set search_path = '' as $$
declare
  cuenta public.usuarios;
  fila public.renovaciones_automaticas;
begin
  select * into strict cuenta from public.usuarios where id = p_usuario for update;
  if cuenta.plan = 'premium' and p_plan = 'basico' and p_acepta_reduccion is distinct from true then
    raise exception 'Confirmá la reducción a Básico para continuar.';
  end if;
  select * into fila from public.renovaciones_automaticas
    where usuario_id = p_usuario and estado <> 'cancelled';
  if found then
    if fila.plan <> p_plan then raise exception 'Gestioná la suscripción existente desde Mi plan.'; end if;
    return jsonb_build_object('creada', false, 'fila', to_jsonb(fila));
  end if;
  if exists(select 1 from public.compras_planes where usuario_id = p_usuario
            and estado in ('nuevo','procesando','pending','unknown')) then
    raise exception 'Terminá o cancelá el pago único que está abierto antes de suscribirte.';
  end if;
  if exists(select 1 from public.compras_planes where usuario_id = p_usuario
            and estado = 'approved' and fecha_activada is null
            and fecha_inicio_programada is not null) then
    raise exception 'Ya tenés un plan pago programado. Esperá a que comience antes de suscribirte.';
  end if;
  insert into public.renovaciones_automaticas(usuario_id, plan, plan_origen, importe, siguiente_cobro)
  values(p_usuario, p_plan, cuenta.plan, p_importe,
    greatest((cuenta.fecha_vencimiento + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires', now()))
  returning * into fila;
  return jsonb_build_object('creada', true, 'fila', to_jsonb(fila));
end $$;

revoke all on function public.preparar_renovacion_automatica(uuid,text,numeric,boolean) from public, anon, authenticated;
grant execute on function public.preparar_renovacion_automatica(uuid,text,numeric,boolean) to service_role;

create or replace function public.acreditar_cuota_plan_automatico(
  p_suscripcion uuid, p_factura text, p_payment text, p_importe numeric, p_debito timestamptz
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  fila public.renovaciones_automaticas;
  cuenta public.usuarios;
  nuevo_vencimiento date;
  cambio_plan boolean;
begin
  select * into strict cuenta from public.usuarios where id = (
    select usuario_id from public.renovaciones_automaticas where id = p_suscripcion
  ) for update;
  select * into strict fila from public.renovaciones_automaticas where id = p_suscripcion for update;
  if p_importe is distinct from fila.importe or p_debito is null or p_debito > now() + interval '1 day' then
    raise exception 'La cuota no coincide con la suscripción';
  end if;
  if exists(select 1 from public.renovaciones_automaticas_cuotas
            where factura_id = p_factura or payment_id = p_payment) then return false; end if;
  cambio_plan := cuenta.plan is distinct from fila.plan;
  if cambio_plan and (
    cuenta.plan is distinct from coalesce(fila.plan_origen, 'gratis')
    or fila.estado = 'cancelled'
    or exists(select 1 from public.renovaciones_automaticas_cuotas where suscripcion_id = fila.id)
  ) then raise exception 'El plan ya cambió, el cobro requiere conciliación'; end if;
  insert into public.renovaciones_procesadas(payment_id,slug)
    values(p_payment,cuenta.slug) on conflict do nothing;
  if not found then return false; end if;
  insert into public.renovaciones_automaticas_cuotas(factura_id,suscripcion_id,payment_id)
    values(p_factura,fila.id,p_payment);
  nuevo_vencimiento := greatest(cuenta.fecha_vencimiento,
    ((p_debito at time zone 'America/Argentina/Buenos_Aires') + interval '1 month')::date);
  if cambio_plan then
    perform public.aplicar_limites_plan(cuenta.slug,fila.plan);
    update public.renovaciones_automaticas set estado = 'cancelled' where id = fila.id;
  end if;
  update public.usuarios set plan = fila.plan, estado_suscripcion = 'activo',
    fecha_vencimiento = nuevo_vencimiento, premium_promo = false where id = cuenta.id;
  if cambio_plan then update public.renovaciones_automaticas set estado = fila.estado where id = fila.id; end if;
  update public.renovaciones_automaticas set ultimo_estado_pago = 'approved', ultimo_debito = p_debito
    where id = fila.id and (ultimo_debito is null or ultimo_debito <= p_debito);
  delete from public.plan_cancelaciones_programadas where usuario_id = cuenta.id;
  return true;
end $$;

revoke all on function public.acreditar_cuota_plan_automatico(uuid,text,text,numeric,timestamptz) from public, anon, authenticated;
grant execute on function public.acreditar_cuota_plan_automatico(uuid,text,text,numeric,timestamptz) to service_role;
