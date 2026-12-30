-- Product-only pickup orders are independent of calendar bookings.
create table public.pedidos_productos (
  id uuid primary key default gen_random_uuid(),
  checkout_key uuid not null,
  slug text not null references public.usuarios(slug) on update cascade on delete cascade,
  consumidor_id uuid not null references public.consumidores(id) on delete cascade,
  producto_id uuid not null,
  cantidad integer not null check (cantidad between 1 and 99),
  nombre text not null,
  precio_unitario numeric(12,2) not null check (precio_unitario > 0),
  importe numeric(14,2) not null check (importe = precio_unitario * cantidad),
  sucursal_id text not null,
  sucursal_nombre text not null,
  sucursal_direccion text not null default '',
  cliente_nombre text not null check (length(cliente_nombre) between 1 and 100),
  cliente_apellido text not null check (length(cliente_apellido) between 1 and 100),
  telefono text not null check (length(telefono) between 7 and 35),
  email text not null,
  metodo_pago text not null check (metodo_pago in ('mercadopago','transferencia','efectivo')),
  vendedor_id text not null,
  canal_online text check (canal_online in ('mercadopago','tarjeta')),
  check ((metodo_pago = 'mercadopago') = (canal_online is not null)),
  estado text not null default 'pendiente' check (estado in ('pendiente','pagado','retirado','cancelado','vencido','reintegrado','reintegro_pendiente')),
  payment_id text unique,
  payment_url text,
  comprobante_path text,
  stock_asignado boolean not null default false,
  created_at timestamptz not null default now(),
  checkout_vence_at timestamptz not null,
  pagado_at timestamptz,
  retirado_at timestamptz,
  revisado_at timestamptz,
  unique(consumidor_id, checkout_key)
);
create index pedidos_productos_negocio_idx on public.pedidos_productos(slug, created_at desc);
create index pedidos_productos_reconciliacion_idx on public.pedidos_productos(revisado_at,created_at) where metodo_pago='mercadopago' and estado in ('pendiente','vencido','reintegro_pendiente');
create index pedidos_productos_cliente_idx on public.pedidos_productos(consumidor_id, slug, created_at desc);
create unique index pedidos_productos_pendiente_idx on public.pedidos_productos(slug,consumidor_id,producto_id) where estado = 'pendiente';
alter table public.pedidos_productos enable row level security;
revoke all on public.pedidos_productos from public, anon, authenticated;
grant select, insert, update on public.pedidos_productos to service_role;

-- Reuse the inventory lock and holds already used by bookings and quotes.
alter table turnits_inventory.reservas add column pedido_id uuid references public.pedidos_productos(id) on delete cascade deferrable initially deferred;
do $migration$
declare old_constraint text;
begin
  select conname into old_constraint from pg_constraint
  where conrelid='turnits_inventory.reservas'::regclass and contype='c'
    and pg_get_constraintdef(oid) like '%num_nonnulls%';
  if old_constraint is null then raise exception 'Missing inventory hold constraint'; end if;
  execute format('alter table turnits_inventory.reservas drop constraint %I',old_constraint);
end
$migration$;
alter table turnits_inventory.reservas
  add constraint reservas_one_order check (num_nonnulls(pago_id,checkout_id,pedido_id)=1),
  add constraint reservas_pedido_extra unique(pedido_id,extra_id);

create or replace function turnits_inventory.verificar(p_slug text,p_extra uuid,p_cantidad integer,p_pago uuid)
returns boolean language plpgsql set search_path = '' as $$
declare disponible integer; producto text; reservado bigint;
begin
  select stock,nombre into disponible,producto
    from public.extras where id=p_extra and slug=p_slug for update;
  if not found then raise exception using errcode='PST01',message='Uno de los productos ya no está disponible.'; end if;
  if disponible is null then return false; end if;
  delete from turnits_inventory.reservas where extra_id=p_extra and vence_at<=clock_timestamp();
  select coalesce(sum(cantidad),0) into reservado from turnits_inventory.reservas
    where extra_id=p_extra and coalesce(pago_id,checkout_id,pedido_id) is distinct from p_pago;
  if disponible-reservado<p_cantidad then
    raise exception using errcode='PST01',message='No hay stock suficiente de '||producto||'.';
  end if;
  return true;
end
$$;

create function turnits_inventory.crear_pedido_producto()
returns trigger language plpgsql security definer set search_path = '' as $$
declare producto public.extras%rowtype; sede public.sucursales%rowtype; plan_negocio text;
begin
  select * into producto from public.extras where id=new.producto_id and slug=new.slug and activo=true and owner_equipo_id is null for update;
  if not found or producto.precio<=0 then raise exception using errcode='PST01',message='Este producto ya no está disponible.'; end if;
  select plan into plan_negocio from public.usuarios where slug=new.slug;
  if new.sucursal_id='principal' then
    select * into sede from public.sucursales where slug=new.slug and es_principal=true;
    if found and not sede.activo then raise exception using errcode='PST01',message='El punto de retiro ya no está disponible.'; end if;
  else
    if plan_negocio is distinct from 'premium' then raise exception using errcode='PST01',message='El punto de retiro ya no está disponible.'; end if;
    select * into sede from public.sucursales where id::text=new.sucursal_id and slug=new.slug and activo=true and es_principal=false;
    if not found then raise exception using errcode='PST01',message='El punto de retiro ya no está disponible.'; end if;
  end if;
  if sede.id is not null then new.sucursal_nombre:=sede.nombre; new.sucursal_direccion:=sede.direccion; end if;
  new.nombre:=producto.nombre;
  new.precio_unitario:=producto.precio;
  new.importe:=round(producto.precio*new.cantidad,2);
  new.estado:='pendiente';
  new.checkout_vence_at:=clock_timestamp()+case new.metodo_pago when 'mercadopago' then interval '30 minutes' when 'efectivo' then interval '3 days' else interval '7 days' end;
  if turnits_inventory.verificar(new.slug,new.producto_id,new.cantidad,null) then
    insert into turnits_inventory.reservas(pedido_id,extra_id,cantidad,vence_at)
      values(new.id,new.producto_id,new.cantidad,new.checkout_vence_at);
  end if;
  return new;
end
$$;
revoke execute on function turnits_inventory.crear_pedido_producto() from public, anon, authenticated;
create trigger inventario_reservar_pedido_producto before insert on public.pedidos_productos
for each row execute function turnits_inventory.crear_pedido_producto();

create function turnits_inventory.transicion_pedido_producto()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.estado=new.estado then return new; end if;
  if new.estado='pagado' and old.estado in ('pendiente','vencido') then
    if new.metodo_pago='mercadopago' and new.payment_id is null then raise exception 'Falta pago verificado'; end if;
    if old.metodo_pago='transferencia' and old.comprobante_path is null then raise exception using errcode='PST01',message='No hay comprobante para este pedido.'; end if;
    if turnits_inventory.verificar(old.slug,old.producto_id,old.cantidad,old.id) then
      update public.extras set stock=stock-old.cantidad where id=old.producto_id and slug=old.slug;
      new.stock_asignado:=true;
    end if;
    new.pagado_at:=coalesce(new.pagado_at,clock_timestamp());
    delete from turnits_inventory.reservas where pedido_id=old.id;
  elsif new.estado in ('cancelado','vencido','reintegro_pendiente','reintegrado') and old.estado in ('pendiente','vencido','cancelado','reintegro_pendiente','pagado','retirado') then
    if new.estado in ('cancelado','vencido') and old.estado in ('pagado','retirado','reintegro_pendiente') then raise exception 'No se puede cancelar un pedido cobrado'; end if;
    delete from turnits_inventory.reservas where pedido_id=old.id;
    if old.estado='pagado' and new.estado='reintegrado' and old.stock_asignado then
      update public.extras set stock=stock+old.cantidad where id=old.producto_id and slug=old.slug and stock is not null;
      new.stock_asignado:=false;
    end if;
  elsif new.estado='retirado' and old.estado='pagado' then
    new.retirado_at:=clock_timestamp();
  else
    raise exception using errcode='PST01',message='El pedido cambió de estado. Actualizá la página.';
  end if;
  return new;
end
$$;
revoke execute on function turnits_inventory.transicion_pedido_producto() from public, anon, authenticated;
create trigger inventario_transicion_pedido_producto before update of estado on public.pedidos_productos
for each row execute function turnits_inventory.transicion_pedido_producto();

-- The API can transition only an existing order and cannot grant stock to
-- another product. The trigger serializes allocation against other holds.
create function public.confirmar_pedido_producto(p_id uuid,p_slug text,p_payment_id text,p_paid_at timestamptz)
returns text language plpgsql security invoker set search_path='' as $$
declare pedido public.pedidos_productos%rowtype;
begin
  select * into pedido from public.pedidos_productos where id=p_id and slug=p_slug for update;
  if not found then raise exception using errcode='PST01',message='Pedido no disponible'; end if;
  if pedido.payment_id is not null and pedido.payment_id is distinct from p_payment_id then
    raise exception using errcode='PST02',message='El pedido ya tiene otro pago.';
  end if;
  if pedido.estado in ('pagado','retirado','reintegrado','reintegro_pendiente') then return pedido.estado; end if;
  if pedido.estado not in ('pendiente','vencido') then raise exception using errcode='PST01',message='Pedido no disponible'; end if;
  if pedido.metodo_pago='mercadopago' and (p_payment_id is null or p_paid_at is null) then raise exception 'Falta pago verificado'; end if;
  if pedido.metodo_pago<>'mercadopago' and (pedido.estado<>'pendiente' or p_payment_id is not null) then raise exception using errcode='PST01',message='Pedido manual no disponible'; end if;
  update public.pedidos_productos set estado='pagado',payment_id=p_payment_id,pagado_at=coalesce(p_paid_at,clock_timestamp()) where id=p_id;
  return 'pagado_nuevo';
end
$$;
revoke execute on function public.confirmar_pedido_producto(uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.confirmar_pedido_producto(uuid,text,text,timestamptz) to service_role;
