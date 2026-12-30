alter table public.extras add column stock integer check (stock >= 0);
alter table public.pagos_pendientes add column stock_vence_at timestamptz;
alter table public.turnos
  add column stock_asignado jsonb,
  add column stock_pago_id uuid references public.pagos_pendientes(id) on delete set null;

create schema if not exists turnits_inventory;
revoke all on schema turnits_inventory from public, anon, authenticated;

create table turnits_inventory.reservas (
  checkout_id uuid references public.consulta_checkouts(id) on delete cascade deferrable initially deferred,
  pago_id uuid references public.pagos_pendientes(id) on delete cascade deferrable initially deferred,
  extra_id uuid references public.extras(id) on delete cascade,
  cantidad integer not null check (cantidad > 0),
  vence_at timestamptz not null,
  check (num_nonnulls(pago_id, checkout_id) = 1),
  unique (pago_id, extra_id),
  unique (checkout_id, extra_id)
);
create index reservas_stock_extra_idx on turnits_inventory.reservas(extra_id, vence_at);
alter table turnits_inventory.reservas enable row level security;

create function turnits_inventory.productos(items jsonb)
returns table(extra_id uuid, cantidad integer)
language sql immutable set search_path = '' as $$
  select (item->>'id')::uuid, sum(coalesce((item->>'cantidad')::integer, 1))::integer
  from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) as x(item)
  where (item->>'id') ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  group by (item->>'id')::uuid
  having sum(coalesce((item->>'cantidad')::integer, 1)) > 0
  order by (item->>'id')::uuid
$$;

-- The catalog row serializes holds, checkout and changes to the physical quantity.
create function turnits_inventory.verificar(p_slug text, p_extra uuid, p_cantidad integer, p_pago uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  disponible integer;
  producto text;
  reservado bigint;
begin
  select stock, nombre into disponible, producto
    from public.extras where id = p_extra and slug = p_slug for update;
  if not found then
    raise exception using errcode = 'PST01', message = 'Uno de los productos ya no está disponible.';
  end if;
  if disponible is null then return false; end if;
  delete from turnits_inventory.reservas where extra_id = p_extra and vence_at <= clock_timestamp();
  select coalesce(sum(cantidad), 0) into reservado from turnits_inventory.reservas
    where extra_id = p_extra and coalesce(pago_id, checkout_id) is distinct from p_pago;
  if disponible - reservado < p_cantidad then
    raise exception using errcode = 'PST01', message = 'No hay stock suficiente de ' || producto || '. Actualizá los productos de tu reserva.';
  end if;
  return true;
end
$$;

create function turnits_inventory.reservar_pago()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  extras jsonb;
  productos jsonb;
  item record;
  vence timestamptz;
begin
  if new.estado <> 'pendiente' or coalesce(new.monto, 0) <= 0 then return new; end if;
  extras := new.extras;
  if jsonb_typeof(new.reserva_items) = 'array' then
    select jsonb_agg(x.producto) into productos
      from jsonb_array_elements(new.reserva_items) as r(item)
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(r.item->'extras') = 'array' then r.item->'extras' else '[]'::jsonb end
      ) as x(producto);
    extras := coalesce(extras, '[]'::jsonb) || coalesce(productos, '[]'::jsonb);
  end if;
  for item in select * from turnits_inventory.productos(extras) loop
    if turnits_inventory.verificar(new.slug, item.extra_id, item.cantidad, null) then
      vence := coalesce(vence, least(clock_timestamp() + interval '30 minutes',
        (new.fecha + new.hora::time) at time zone 'America/Argentina/Buenos_Aires'));
      insert into turnits_inventory.reservas(pago_id,extra_id,cantidad,vence_at)
        values (new.id,item.extra_id,item.cantidad,vence);
      new.stock_vence_at := vence;
    end if;
  end loop;
  return new;
end
$$;

create function turnits_inventory.liberar_pago()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.estado in ('rechazado', 'cancelado', 'vencido') then
    delete from turnits_inventory.reservas where pago_id = new.id;
  end if;
  return new;
end
$$;

create function turnits_inventory.asignar_turno()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  item record;
  pago uuid;
begin
  if new.estado = 'cancelado' then return new; end if;
  pago := coalesce(new.stock_pago_id, new.grupo_reserva_id);
  if new.presupuesto_id is not null then
    select id into pago from public.consulta_checkouts where presupuesto_id = new.presupuesto_id;
    if coalesce(jsonb_array_length(new.extras),0) = 0 then
      new.extras := turnits_inventory.productos_presupuesto(new.presupuesto_id);
      select coalesce(sum((item->>'precio')::numeric),0) into new.monto_extras from jsonb_array_elements(new.extras) as x(item);
    end if;
  end if;
  new.stock_asignado := '{}'::jsonb;
  for item in select * from turnits_inventory.productos(new.extras) loop
    if turnits_inventory.verificar(new.slug, item.extra_id, item.cantidad, pago) then
      update public.extras set stock = stock - item.cantidad where id = item.extra_id;
      new.stock_asignado := new.stock_asignado || jsonb_build_object(item.extra_id::text,item.cantidad);
    end if;
    delete from turnits_inventory.reservas where coalesce(pago_id, checkout_id) = pago and extra_id = item.extra_id and cantidad <= item.cantidad;
    update turnits_inventory.reservas set cantidad = cantidad - item.cantidad
      where coalesce(pago_id, checkout_id) = pago and extra_id = item.extra_id and cantidad > item.cantidad;
  end loop;
  return new;
end
$$;

create function turnits_inventory.liberar_turno()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  item record;
begin
  if tg_op = 'UPDATE' then
    if old.estado = 'cancelado' and new.estado <> 'cancelado' then
      -- Reactivation uses the same inventory rules as a new reservation.
      new := turnits_inventory.reactivar_turno(new);
      return new;
    end if;
    if new.estado <> 'cancelado' or old.estado = 'cancelado' then return new; end if;
  end if;
  if old.estado = 'pendiente' or old.fecha + old.hora > (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires') then
    for item in select key, value from jsonb_each_text(coalesce(old.stock_asignado,'{}'::jsonb)) order by key loop
      update public.extras set stock = stock + item.value::integer
        where id = item.key::uuid and slug = old.slug and stock is not null;
    end loop;
    if tg_op = 'UPDATE' then new.stock_asignado := null; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create function turnits_inventory.reactivar_turno(turno public.turnos)
returns public.turnos language plpgsql set search_path = '' as $$
declare item record;
begin
  if turno.stock_asignado is not null then return turno; end if;
  turno.stock_asignado := '{}'::jsonb;
  for item in select * from turnits_inventory.productos(turno.extras) loop
    if turnits_inventory.verificar(turno.slug,item.extra_id,item.cantidad,null) then
      update public.extras set stock = stock - item.cantidad where id = item.extra_id;
      turno.stock_asignado := turno.stock_asignado || jsonb_build_object(item.extra_id::text,item.cantidad);
    end if;
  end loop;
  return turno;
end
$$;


create function turnits_inventory.productos_presupuesto(p_presupuesto uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  encoded text;
  items jsonb;
begin
  select (regexp_match(detalle, '\[productos:([A-Za-z0-9_-]+)\]\s*$'))[1]
    into encoded from public.consulta_presupuestos where id = p_presupuesto;
  if encoded is null then return '[]'::jsonb; end if;
  encoded := translate(encoded, '-_', '+/');
  items := convert_from(decode(encoded || repeat('=', (4-length(encoded)%4)%4), 'base64'), 'UTF8')::jsonb;
  return case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end;
exception when data_exception then
  return '[]'::jsonb;
end
$$;

create function turnits_inventory.reservar_presupuesto()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  negocio text;
  vence timestamptz;
  item record;
begin
  perform pg_advisory_xact_lock(hashtextextended('stock-presupuesto:' || new.presupuesto_id::text, 0));
  if exists (select 1 from public.consulta_checkouts where presupuesto_id = new.presupuesto_id) then return new; end if;
  select c.slug, p.vence_at into negocio, vence from public.consulta_presupuestos p
    join public.consultas c on c.id = p.consulta_id where p.id = new.presupuesto_id;
  for item in select * from turnits_inventory.productos(turnits_inventory.productos_presupuesto(new.presupuesto_id)) loop
    if turnits_inventory.verificar(negocio,item.extra_id,item.cantidad,null) then
      insert into turnits_inventory.reservas(checkout_id,extra_id,cantidad,vence_at)
        values (new.id,item.extra_id,item.cantidad,vence);
    end if;
  end loop;
  return new;
end
$$;

create trigger inventario_reservar_presupuesto before insert on public.consulta_checkouts
for each row execute function turnits_inventory.reservar_presupuesto();

revoke execute on all functions in schema turnits_inventory from public, anon, authenticated;

create trigger inventario_reservar_pago before insert on public.pagos_pendientes
for each row execute function turnits_inventory.reservar_pago();
create trigger inventario_liberar_pago after update of estado on public.pagos_pendientes
for each row execute function turnits_inventory.liberar_pago();
create trigger inventario_asignar_turno before insert on public.turnos
for each row execute function turnits_inventory.asignar_turno();
create trigger inventario_liberar_turno before update of estado or delete on public.turnos
for each row execute function turnits_inventory.liberar_turno();

create function public.stock_disponible_productos(p_ids uuid[])
returns table(id uuid, stock integer)
language sql stable security definer set search_path = '' as $$
  select e.id, case when e.stock is not null then greatest(0, e.stock - coalesce((
    select sum(r.cantidad) from turnits_inventory.reservas r
      where r.extra_id = e.id and r.vence_at > statement_timestamp()
  ), 0))::integer end
  from public.extras e where e.id = any(p_ids)
$$;
revoke execute on function public.stock_disponible_productos(uuid[]) from public, anon, authenticated;
grant execute on function public.stock_disponible_productos(uuid[]) to service_role;
