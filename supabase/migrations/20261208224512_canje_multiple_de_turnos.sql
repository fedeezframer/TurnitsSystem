create function public.confirmar_grupo_con_tickets(p_pending_id uuid, p_periodos uuid[])
returns uuid[] language plpgsql security invoker set search_path = '' as $$
declare
  parent public.pagos_pendientes%rowtype;
  item jsonb;
  child_id uuid;
  booking_id uuid;
  bookings uuid[] := '{}';
  position integer := 0;
begin
  select * into parent from public.pagos_pendientes where id = p_pending_id for update;
  if not found or parent.consumidor_id is null or parent.monto is distinct from 0
     or jsonb_typeof(parent.reserva_items) is distinct from 'array'
     or cardinality(p_periodos) is distinct from jsonb_array_length(parent.reserva_items)
     or cardinality(p_periodos) not between 1 and 100 then
    raise exception 'Grupo de canjes inválido.' using errcode = 'P0001';
  end if;
  select array_agg(id order by grupo_reserva_orden) into bookings
    from public.turnos where grupo_reserva_id = parent.id;
  if bookings is not null then return bookings; end if;
  bookings := '{}';
  perform pg_advisory_xact_lock(hashtextextended(parent.slug, 0));

  for item in select value from jsonb_array_elements(parent.reserva_items) loop
    position := position + 1;
    if p_periodos[position] is null or (item->>'precio')::numeric is distinct from 0 or
       (item->>'fecha')::date + (item->>'hora')::time <= (now() at time zone 'America/Argentina/Buenos_Aires') then
      raise exception 'Un turno del carrito ya no está disponible para canjear.' using errcode = 'P0001';
    end if;
    insert into public.pagos_pendientes(
      slug,nombre,apellido,telefono,email,fecha,hora,servicio_id,servicio_nombre,
      equipo_id,equipo_nombre,precio_servicio,metodo_pago,monto,estado,reserva_items,consumidor_id
    ) values (
      parent.slug,parent.nombre,parent.apellido,parent.telefono,parent.email,(item->>'fecha')::date,
      item->>'hora',(item->>'servicio_id')::uuid,item->>'servicio_nombre',
      (item->>'equipo_id')::uuid,item->>'equipo_nombre',0,'total',0,'pendiente',jsonb_build_array(item),parent.consumidor_id
    ) returning id into child_id;
    perform public.reservar_tickets_membresia(p_periodos[position], child_id, true, '{}'::jsonb);
    select (public.confirmar_reserva_grupo(child_id, null, false))[1] into booking_id;
    update public.turnos set grupo_reserva_id = parent.id, grupo_reserva_orden = position - 1,
      sucursal_id = (item->>'sucursal_id')::uuid where id = booking_id;
    update public.pagos_pendientes set estado = 'aprobado' where id = child_id;
    bookings := array_append(bookings, booking_id);
  end loop;
  update public.pagos_pendientes set estado = 'aprobado' where id = parent.id;
  return bookings;
end;
$$;

revoke all on function public.confirmar_grupo_con_tickets(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.confirmar_grupo_con_tickets(uuid, uuid[]) to service_role;

-- Keep the existing confirmation rules and raise the old basket size limit.
do $$
declare
  definition text := pg_get_functiondef('public.confirmar_reserva_grupo(uuid,text,boolean)'::regprocedure);
begin
  if strpos(definition, 'jsonb_array_length(parent.reserva_items) > 8') = 0 then
    raise exception 'Revisá el límite de la función de confirmación de turnos.';
  end if;
  execute replace(definition, 'jsonb_array_length(parent.reserva_items) > 8', 'jsonb_array_length(parent.reserva_items) > 100');
end;
$$;

