create or replace function turnits_inventory.asignar_turno()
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
      select coalesce(sum((x.item->>'precio')::numeric),0) into new.monto_extras from jsonb_array_elements(new.extras) as x(item);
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
