create table public.renovaciones_automaticas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  plan text not null check (plan in ('basico', 'premium')),
  importe numeric not null check (importe > 0),
  estado text not null default 'creating' check (estado in ('creating', 'pending', 'authorized', 'paused', 'cancelled')),
  proveedor_id text unique,
  enlace text,
  siguiente_cobro timestamptz,
  ultimo_estado_pago text check (ultimo_estado_pago in ('approved','rejected')),
  ultimo_debito timestamptz,
  creada_at timestamptz not null default now()
);
create unique index renovaciones_automaticas_en_curso
  on public.renovaciones_automaticas (usuario_id) where estado <> 'cancelled';

create table public.renovaciones_automaticas_cuotas (
  factura_id text primary key,
  suscripcion_id uuid not null references public.renovaciones_automaticas(id) on delete cascade,
  payment_id text not null unique
);

alter table public.renovaciones_automaticas enable row level security;
alter table public.renovaciones_automaticas_cuotas enable row level security;
revoke all on public.renovaciones_automaticas, public.renovaciones_automaticas_cuotas from public, anon, authenticated;
grant select, insert, update on public.renovaciones_automaticas to service_role;

create function public.preparar_renovacion_automatica(p_usuario uuid, p_plan text, p_importe numeric)
returns jsonb language plpgsql set search_path = '' as $$
declare
  cuenta public.usuarios;
  fila public.renovaciones_automaticas;
begin
  select * into strict cuenta from public.usuarios where id = p_usuario for update;
  if cuenta.plan <> 'gratis' and cuenta.plan <> p_plan then
    raise exception 'Elegí tu plan actual para activar la renovación automática.';
  end if;
  select * into fila from public.renovaciones_automaticas where usuario_id = p_usuario and estado <> 'cancelled';
  if found then return jsonb_build_object('creada', false, 'fila', to_jsonb(fila)); end if;
  if exists (select 1 from public.compras_planes where usuario_id = p_usuario and estado in ('nuevo','procesando','pending','unknown')) then
    raise exception 'Terminá o cancelá el pago único que está abierto antes de suscribirte.';
  end if;

  insert into public.renovaciones_automaticas(usuario_id, plan, importe, siguiente_cobro)
  values(p_usuario, p_plan, p_importe, greatest((cuenta.fecha_vencimiento + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires', now()))
  returning * into fila;
  return jsonb_build_object('creada', true, 'fila', to_jsonb(fila));
end $$;

create function public.proteger_checkout_plan_automatico()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform 1 from public.usuarios where id = new.usuario_id for update;
  if exists (select 1 from public.renovaciones_automaticas where usuario_id = new.usuario_id and estado <> 'cancelled') then
    raise exception 'Cancelá o completá la renovación automática desde Mi plan antes de iniciar otro pago.';
  end if;
  return new;
end $$;
create trigger proteger_checkout_plan_automatico before insert on public.compras_planes
  for each row execute function public.proteger_checkout_plan_automatico();

create function public.proteger_cuenta_plan_automatico()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.renovaciones_automaticas where usuario_id = old.id and estado <> 'cancelled') then
    raise exception 'Cancelá la renovación automática desde Mi plan antes de cambiar de plan o eliminar tu cuenta.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create trigger proteger_baja_plan_automatico before delete on public.usuarios
  for each row execute function public.proteger_cuenta_plan_automatico();
create trigger proteger_cambio_plan_automatico before update of plan on public.usuarios
  for each row when (old.plan <> 'gratis' and old.plan is distinct from new.plan)
  execute function public.proteger_cuenta_plan_automatico();

create function public.acreditar_cuota_plan_automatico(
  p_suscripcion uuid, p_factura text, p_payment text, p_importe numeric, p_debito timestamptz
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  fila public.renovaciones_automaticas;
  cuenta public.usuarios;
  nuevo_vencimiento date;
begin
  select * into strict fila from public.renovaciones_automaticas where id = p_suscripcion;
  select * into strict cuenta from public.usuarios where id = fila.usuario_id for update;
  if p_importe is distinct from fila.importe or p_debito is null or p_debito > now() + interval '1 day' then
    raise exception 'La cuota no coincide con la suscripción';
  end if;
  if exists (select 1 from public.renovaciones_automaticas_cuotas where factura_id = p_factura or payment_id = p_payment) then
    return false;
  end if;
  if cuenta.plan <> fila.plan and (cuenta.plan <> 'gratis' or exists (
    select 1 from public.renovaciones_automaticas_cuotas where suscripcion_id = fila.id
  )) then
    raise exception 'El plan ya cambió, el cobro requiere conciliación';
  end if;
  insert into public.renovaciones_procesadas(payment_id, slug) values(p_payment, cuenta.slug) on conflict do nothing;
  if not found then return false; end if;
  insert into public.renovaciones_automaticas_cuotas(factura_id, suscripcion_id, payment_id)
  values(p_factura, fila.id, p_payment);

  nuevo_vencimiento := greatest(cuenta.fecha_vencimiento, ((p_debito at time zone 'America/Argentina/Buenos_Aires') + interval '1 month')::date);
  if cuenta.plan <> fila.plan then perform public.aplicar_limites_plan(cuenta.slug, fila.plan); end if;
  update public.usuarios set plan = fila.plan, estado_suscripcion = 'activo',
    fecha_vencimiento = nuevo_vencimiento, premium_promo = false where id = cuenta.id;
  update public.renovaciones_automaticas set ultimo_estado_pago = 'approved', ultimo_debito = p_debito
    where id = fila.id and (ultimo_debito is null or ultimo_debito <= p_debito);
  return true;
end $$;

revoke all on function public.preparar_renovacion_automatica(uuid, text, numeric) from public, anon, authenticated;
revoke all on function public.proteger_checkout_plan_automatico() from public, anon, authenticated;
revoke all on function public.proteger_cuenta_plan_automatico() from public, anon, authenticated;
revoke all on function public.acreditar_cuota_plan_automatico(uuid, text, text, numeric, timestamptz) from public, anon, authenticated;
grant execute on function public.preparar_renovacion_automatica(uuid, text, numeric) to service_role;
grant execute on function public.proteger_checkout_plan_automatico() to service_role;
grant execute on function public.acreditar_cuota_plan_automatico(uuid, text, text, numeric, timestamptz) to service_role;
notify pgrst, 'reload schema';
