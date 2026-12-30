create or replace function public.crear_turno_con_credito(p_turno jsonb, p_comision jsonb, p_solicitud uuid,
    p_forzar boolean, p_capacidad integer, p_duracion_default integer)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
    entrada public.turnos := jsonb_populate_record(null::public.turnos, p_turno);
    comision public.turnits_comisiones := jsonb_populate_record(null::public.turnits_comisiones, p_comision);
    turno public.turnos;
    cuenta uuid;
    saldo jsonb;
    mes date;
    es_dueno boolean;
begin
    select id into strict cuenta from public.usuarios where slug = entrada.slug;
    perform pg_advisory_xact_lock(hashtextextended('creditos-manuales:' || cuenta::text, 0));
    select t.* into turno from public.creditos_manuales_consumos c
        left join public.turnos t on t.id = c.turno_id
        where c.usuario_id = cuenta and c.solicitud_id = p_solicitud;
    if found then
        if turno.id is null then return jsonb_build_object('error', 'solicitud_usada'); end if;
        return jsonb_build_object('id', turno.id, 'gestion_token', turno.gestion_token);
    end if;

    saldo := public.saldo_creditos_manuales(entrada.slug);
    if (saldo->>'incluidos')::integer > 0 then mes := (saldo->>'mes')::date;
    elsif (saldo->>'adicionales')::integer <= 0 then return jsonb_build_object('error', 'sin_creditos');
    end if;

    if not p_forzar then
        select "es_dueño" into es_dueno from public.equipo where id = entrada.equipo_id;
        if (select count(*) from public.turnos t left join public.servicios s on s.id = t.servicio_id
            where t.slug = entrada.slug and t.fecha = entrada.fecha and t.estado in ('confirmado', 'pendiente')
              and (entrada.equipo_id is null or t.equipo_id = entrada.equipo_id or (es_dueno and t.equipo_id is null))
              and (entrada.fecha + entrada.hora) < (t.fecha + t.hora) + make_interval(mins => coalesce(t.duracion_reservada, s.duracion, p_duracion_default))
              and (entrada.fecha + entrada.hora) + make_interval(mins => entrada.duracion_reservada) > (t.fecha + t.hora)
        ) >= p_capacidad then
            return jsonb_build_object('error', 'conflicto');
        end if;
    end if;

    insert into public.turnos (slug, equipo_id, equipo_nombre, nombre, telefono, email, fecha, hora,
        servicio_id, servicio_nombre, duracion_reservada, precio_cobrado, monto_pagado, estado, metodo_pago,
        pago_estado, fecha_pago, extras, monto_extras, ajuste_cobro)
    values (entrada.slug, entrada.equipo_id, entrada.equipo_nombre, entrada.nombre, coalesce(entrada.telefono, ''),
        entrada.email, entrada.fecha, entrada.hora, entrada.servicio_id, entrada.servicio_nombre,
        entrada.duracion_reservada, entrada.precio_cobrado, entrada.monto_pagado, entrada.estado,
        entrada.metodo_pago, entrada.pago_estado, entrada.fecha_pago,
        coalesce(entrada.extras, '[]'), coalesce(entrada.monto_extras, 0), entrada.ajuste_cobro)
    returning * into turno;

    if comision.importe > 0 then
        insert into public.turnits_comisiones (slug, turno_id, telefono_negocio, nombre_negocio, fecha_turno,
            servicio, metodo_pago, base_calculo, tasa, importe, periodo)
        values (turno.slug, turno.id, comision.telefono_negocio, comision.nombre_negocio, turno.fecha,
            comision.servicio, comision.metodo_pago, comision.base_calculo, comision.tasa, comision.importe, comision.periodo);
    end if;

    insert into public.creditos_manuales_consumos (usuario_id, solicitud_id, turno_id, mes_incluido)
        values (cuenta, p_solicitud, turno.id, mes);
    return jsonb_build_object('id', turno.id, 'gestion_token', turno.gestion_token);
end;
$$;
