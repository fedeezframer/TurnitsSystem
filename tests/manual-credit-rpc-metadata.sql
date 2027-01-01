-- Transactional integration test, synthetic data only. Run on staging/local
-- after applying manual_turn_metadata_retry_scope. Every write rolls back.
begin;
set local role service_role;
do $test$
declare
    token text := 'qa-manual-rpc-' || gen_random_uuid()::text;
    cuenta uuid;
    slug_prueba text;
    profesional_a uuid;
    profesional_b uuid;
    slug_ajeno text;
    profesional_ajeno uuid;
    solicitud uuid := gen_random_uuid();
    entrada jsonb;
    resultado jsonb;
    repetido jsonb;
    bloqueado jsonb;
    id_turno uuid;
    guardado public.turnos;
    saldo_antes integer;
    saldo_despues integer;
begin
    insert into public.usuarios (email,password,business_name,slug,plan)
        values (token || '@example.invalid','qa-transaction-only',token,token,'premium')
        returning id,slug into cuenta,slug_prueba;
    insert into public.equipo (slug,nombre,"es_dueño") values (slug_prueba,'Profesional QA A',false) returning id into profesional_a;
    insert into public.equipo (slug,nombre,"es_dueño") values (slug_prueba,'Profesional QA B',false) returning id into profesional_b;
    insert into public.usuarios (email,password,business_name,slug,plan)
        values (token || '-otro@example.invalid','qa-transaction-only',token || '-otro',token || '-otro','premium')
        returning slug into slug_ajeno;
    insert into public.equipo (slug,nombre,"es_dueño") values (slug_ajeno,'Profesional QA otro negocio',false) returning id into profesional_ajeno;
    saldo_antes := (public.saldo_creditos_manuales(slug_prueba)->>'incluidos')::integer;
    entrada := jsonb_build_object(
        'slug',slug_prueba,'equipo_id',profesional_a,'equipo_nombre','Profesional QA A',
        'nombre','Cliente QA','apellido','Apellido QA','telefono','',
        'fecha',current_date + 7,'hora','10:00:00','servicio_nombre','Servicio QA','duracion_reservada',45,
        'precio_cobrado',10000,'monto_pagado',3000,'estado','confirmado','metodo_pago','transferencia',
        'pago_estado','aprobado','fecha_pago',now(),'tipo_cobro','sena','porcentaje_sena',30,
        'extras','[]'::jsonb,'monto_extras',0,
        'ajuste_cobro',jsonb_build_object('tipo','sena','centavos',300000,'origen','pago_registrado','medio','transferencia'));
    resultado := public.crear_turno_con_credito(entrada,null,solicitud,true,1,30);
    if resultado->>'id' is null or resultado->>'gestion_token' is null then
        raise exception 'RPC did not create synthetic turn';
    end if;
    id_turno := (resultado->>'id')::uuid;
    select * into strict guardado from public.turnos where id=id_turno;
    if guardado.apellido is distinct from 'Apellido QA' or guardado.tipo_cobro is distinct from 'sena'
       or guardado.porcentaje_sena is distinct from 30 or guardado.monto_pagado is distinct from 3000
       or guardado.precio_cobrado is distinct from 10000 or guardado.duracion_reservada is distinct from 45 then
        raise exception 'manual booking metadata not preserved';
    end if;
    repetido := public.crear_turno_con_credito(entrada,null,solicitud,true,1,30);
    if repetido is distinct from resultado then raise exception 'same-team retry changed booking'; end if;
    bloqueado := public.crear_turno_con_credito(entrada || jsonb_build_object('equipo_id',profesional_b),null,solicitud,true,1,30);
    if bloqueado is distinct from '{"error":"solicitud_usada"}'::jsonb then raise exception 'different employee retry exposed booking'; end if;
    bloqueado := public.crear_turno_con_credito(entrada || jsonb_build_object('equipo_id',null),null,solicitud,true,1,30);
    if bloqueado is distinct from '{"error":"solicitud_usada"}'::jsonb then raise exception 'unassigned retry exposed booking'; end if;
    bloqueado := public.crear_turno_con_credito(entrada || jsonb_build_object('equipo_id',gen_random_uuid()),null,gen_random_uuid(),true,1,30);
    if bloqueado is distinct from '{"error":"profesional_invalido"}'::jsonb then raise exception 'nonexistent professional was accepted'; end if;
    bloqueado := public.crear_turno_con_credito(entrada || jsonb_build_object('equipo_id',profesional_ajeno),null,gen_random_uuid(),true,1,30);
    if bloqueado is distinct from '{"error":"profesional_invalido"}'::jsonb then raise exception 'other tenant professional was accepted'; end if;
    update public.turnos set equipo_id=profesional_b,equipo_nombre='Profesional QA B' where id=id_turno;
    bloqueado := public.crear_turno_con_credito(entrada,null,solicitud,true,1,30);
    if bloqueado is distinct from '{"error":"solicitud_usada"}'::jsonb then raise exception 'reassigned retry exposed booking'; end if;
    saldo_despues := (public.saldo_creditos_manuales(slug_prueba)->>'incluidos')::integer;
    if saldo_despues is distinct from saldo_antes - 1
      or (select count(*) from public.creditos_manuales_consumos where usuario_id=cuenta) <> 1
      or (select count(*) from public.turnos where slug=slug_prueba) <> 1
      or exists (select 1 from public.turnits_comisiones where slug=slug_prueba) then
        raise exception 'retry duplicated credits, appointments or charges';
    end if;
end $test$;
rollback;
select 'PASS: metadata, same-team retry, cross-team/unassigned/reassigned rejection, foreign member rejection, exactly one credit, no commission, rollback' as resultado;
