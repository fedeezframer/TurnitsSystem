-- LOCAL/SYNTHETIC only, never execute against production or staging DB.
-- Requires all preceding migrations and the QA Otturn migration.
begin;
set local role service_role;
do $test$
declare
 token text := 'qa-otturn-'||gen_random_uuid()::text;
 cuenta uuid; slug_prueba text; profesional_a uuid; profesional_b uuid;
 turno_a uuid; turno_b uuid; solicitud uuid:=gen_random_uuid(); mover uuid:=gen_random_uuid();
 entrada jsonb; r jsonb; dia date:=current_date+10; saldo_antes int;
begin
 insert into public.usuarios(email,password,business_name,slug,plan)
 values(token||'@example.invalid','qa-only',token,token,'premium')
 returning id,slug into cuenta,slug_prueba;
 insert into public.equipo(slug,nombre,"es_dueño") values(slug_prueba,'QA A',false) returning id into profesional_a;
 insert into public.equipo(slug,nombre,"es_dueño") values(slug_prueba,'QA B',false) returning id into profesional_b;
 saldo_antes:=(public.saldo_creditos_manuales(slug_prueba)->>'incluidos')::int;
 entrada:=jsonb_build_object('slug',slug_prueba,'equipo_id',profesional_a,'sucursal_id',null,
  'nombre','QA','telefono','','fecha',dia,'hora','10:00','duracion_reservada',45,
  'precio_cobrado',0,'monto_pagado',0,'estado','confirmado','metodo_pago','none',
  'pago_estado','sin_pago','_solicitud_huella',repeat('a',64));
 r:=public.crear_turno_con_credito_v2(entrada,null,solicitud,false,1,30);
 turno_a:=(r->>'id')::uuid;
 if turno_a is null then raise exception 'create failure %',r; end if;
 r:=public.crear_turno_con_credito_v2(entrada,null,solicitud,false,1,30);
 if (r->>'id')::uuid is distinct from turno_a or (r->>'repetido')::boolean is distinct from true then raise exception 'retry failure %',r; end if;
 r:=public.crear_turno_con_credito_v2(entrada||jsonb_build_object('_solicitud_huella',repeat('b',64)),null,solicitud,false,1,30);
 if r->>'error' is distinct from 'solicitud_usada' then raise exception 'changed content accepted %',r; end if;
 r:=public.crear_turno_con_credito_v2(entrada||jsonb_build_object('hora','10:30','_solicitud_huella',repeat('c',64)),null,gen_random_uuid(),false,1,30);
 if r->>'error' is distinct from 'conflicto' then raise exception 'duration conflict ignored %',r; end if;
 r:=public.crear_turno_con_credito_v2(entrada||jsonb_build_object('equipo_id',profesional_b,'hora','10:30','_solicitud_huella',repeat('d',64)),null,gen_random_uuid(),false,1,30);
 turno_b:=(r->>'id')::uuid;
 if turno_b is null then raise exception 'different professional should not compete %',r; end if;
 r:=public.crear_turno_con_credito_v2(entrada||jsonb_build_object('hora','11:30','_solicitud_huella',repeat('e',64)),null,gen_random_uuid(),false,1,30);
 if r->>'id' is null then raise exception 'create destination fixture %',r; end if;
 r:=public.mover_turno_otturn(slug_prueba,turno_a,mover,dia,'10:00',profesional_a,null,'confirmado',null,45,dia,'11:15',true);
 if r->>'error' is distinct from 'conflicto' then raise exception 'overlap destination accepted %',r; end if;
 r:=public.mover_turno_otturn(slug_prueba,turno_a,mover,dia,'10:00',profesional_b,null,'confirmado',null,45,dia,'09:00',true);
 if r->>'error' is distinct from 'cambio' then raise exception 'changed professional accepted %',r; end if;
 r:=public.mover_turno_otturn(slug_prueba,turno_a,mover,dia,'10:00',profesional_a,null,'confirmado',null,45,dia,'09:00',true);
 if (r->>'id')::uuid is distinct from turno_a then raise exception 'move failure %',r; end if;
 r:=public.mover_turno_otturn(slug_prueba,turno_a,mover,dia,'10:00',profesional_a,null,'confirmado',null,45,dia,'09:00',true);
 if (r->>'repetido')::boolean is distinct from true then raise exception 'move replay failed %',r; end if;
 r:=public.mover_turno_otturn(slug_prueba,turno_a,mover,dia,'10:00',profesional_a,null,'confirmado',null,45,dia,'09:30',true);
 if r->>'error' is distinct from 'cambio' then raise exception 'same receipt changed destination %',r; end if;
 if (select count(*) from public.creditos_manuales_consumos where usuario_id=cuenta)<>3
   or (public.saldo_creditos_manuales(slug_prueba)->>'incluidos')::int <> saldo_antes-3
   or (select count(*) from public.otturn_reprogramaciones_aplicadas where usuario_id=cuenta)<>1
 then raise exception 'duplicate consumption or receipt'; end if;
end $test$;
rollback;
-- Parallel local test (not verified here): use two sessions, same synthetic
-- tenant, overlapping destination, both calls strict v2/mover_turno_otturn.
-- First tx must hold the account lock until commit; the second must wait and
-- return conflicto. Also race identical request UUID and compare returned id.
