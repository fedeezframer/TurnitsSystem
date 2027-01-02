begin;
set local role service_role;
do $test$
declare slug text:='qa-global-'||gen_random_uuid()::text; dia date:=current_date+10; a uuid; b uuid; svc uuid; blocked uuid; origin uuid; offer uuid; parent uuid; group_ok uuid; checkout uuid; req uuid; client uuid; period uuid; ticket_parent uuid; ticket_fail uuid; r jsonb; fila jsonb; n int;
begin
 insert into public.usuarios(slug,email,password,business_name,plan) values(slug,slug||'@example.invalid','local','QA','premium');
 insert into public.equipo(slug,nombre,"es_dueño") values(slug,'A',false) returning id into a;
 insert into public.equipo(slug,nombre,"es_dueño") values(slug,'B',false) returning id into b;
 insert into public.servicios(slug,duracion,capacidad) values(slug,45,1) returning id into svc;
 insert into public.servicio_equipo values(svc,a),(svc,b);
 insert into public.turnos(slug,nombre,fecha,hora,servicio_id,equipo_id,estado,pago_estado,metodo_pago) values(slug,'QA',dia,'10:00',svc,a,'confirmado','sin_pago','none') returning id into blocked;
 if (select duracion_reservada from public.turnos where id=blocked)<>45 then raise exception 'duration snapshot missing'; end if;
 begin
   insert into public.turnos(slug,nombre,fecha,hora,servicio_id,equipo_id,estado) values(slug,'collision',dia,'10:30',svc,a,'pendiente');
   raise exception 'ordinary overlapping booking accepted';
 exception when raise_exception then if sqlerrm<>'Ese horario ya fue reservado. Elegí otro.' then raise; end if; end;
 insert into public.turnos(slug,nombre,fecha,hora,servicio_id,equipo_id,estado) values(slug,'other team',dia,'10:30',svc,b,'confirmado');
 fila:=jsonb_build_object('slug',slug,'equipo_id',a,'sucursal_id',null,'nombre','force','telefono','','fecha',dia,'hora','10:10','servicio_id',svc,'duracion_reservada',45,'precio_cobrado',0,'monto_pagado',0,'estado','pendiente','metodo_pago','none','pago_estado','sin_pago','_solicitud_huella',repeat('a',64));
 r:=public.crear_turno_con_credito_v2(fila,null,gen_random_uuid(),true,1,30);
 if r->>'id' is null then raise exception 'manual force failed %',r; end if;
 origin:=(r->>'id')::uuid;
 update public.turnos set estado='confirmado' where id=origin;
 -- Competing MP approval is persisted once, not fabricated into another turn.
 fila:=fila||jsonb_build_object('nombre','MP','hora','10:25','estado','confirmado','pago_estado','aprobado','metodo_pago','mercadopago','monto_pagado',500,'precio_cobrado',500,'payment_id','qa-mp-conflict','moneda','ARS');
 r:=public.confirmar_pago_turno_seguro(fila,null);
 if r->>'status' is distinct from 'review' then raise exception 'MP collision not recorded %',r; end if;
 update public.turnos set estado='cancelado' where id in(blocked,origin);
 r:=public.confirmar_pago_turno_seguro(fila,null);
 if r->>'status' is distinct from 'review' then raise exception 'late retry booked previously conflicted payment %',r; end if;
 if (select count(*) from public.pagos_reserva_revision where payment_id='qa-mp-conflict' and importe=500)<>1 then raise exception 'review not durable/unique'; end if;
 if exists(select 1 from public.turnos where payment_id='qa-mp-conflict') then raise exception 'fake successful booking'; end if;
 -- Successful payment replay.
 fila:=fila||jsonb_build_object('hora','11:30','payment_id','qa-mp-success');
 r:=public.confirmar_pago_turno_seguro(fila,null); if r->>'status' is distinct from 'inserted' then raise exception 'successful MP failed %',r; end if;
 r:=public.confirmar_pago_turno_seguro(fila,null); if r->>'status' is distinct from 'duplicate' then raise exception 'duplicate payment not recognized %',r; end if;
 -- Distinct approvals for one checkout are not two bookings, even capacity 2.
 update public.servicios set capacidad=2 where id=svc;
 insert into public.pagos_pendientes(slug,nombre,telefono,metodo_pago,monto,estado) values(slug,'checkout','','total',500,'pendiente') returning id into checkout;
 fila:=fila||jsonb_build_object('hora','17:00','payment_id','qa-checkout-first');
 r:=public.confirmar_pago_turno_seguro(fila,checkout);
 if r->>'status' is distinct from 'inserted' then raise exception 'checkout first payment failed %',r; end if;
 fila:=fila||jsonb_build_object('payment_id','qa-checkout-second');
 r:=public.confirmar_pago_turno_seguro(fila,checkout);
 if r->>'status' is distinct from 'review' then raise exception 'second checkout charge produced booking %',r; end if;
 if (select count(*) from public.turnos where stock_pago_id=checkout)<>1 then raise exception 'checkout duplicated'; end if;
 if (select payment_id from public.pagos_pendientes where id=checkout) is distinct from 'qa-checkout-first'
   or (select estado from public.pagos_pendientes where id=checkout) is distinct from 'aprobado'
 then raise exception 'second charge replaced canonical approved checkout id'; end if;
 -- Repair historic post-commit pending state on exact receipt replay, but
 -- never overwrite a different already-approved identity.
 update public.pagos_pendientes set estado='pendiente',payment_id=null where id=checkout;
 fila:=fila||jsonb_build_object('payment_id','qa-checkout-first');
 r:=public.confirmar_pago_turno_seguro(fila,checkout);
 if r->>'status' is distinct from 'duplicate' or (select payment_id from public.pagos_pendientes where id=checkout) is distinct from 'qa-checkout-first' then raise exception 'historical checkout recovery failed'; end if;
 update public.pagos_pendientes set estado='aprobado',payment_id='qa-historical-approved' where id=checkout;
 perform public.confirmar_pago_turno_seguro(fila,checkout);
 if (select payment_id from public.pagos_pendientes where id=checkout) is distinct from 'qa-historical-approved' then raise exception 'existing approved identity overwritten'; end if;
 update public.servicios set capacidad=1 where id=svc;
 -- Real legacy group RPC wrapped by payment lock. Occupied child rolls back all.
 insert into public.pagos_pendientes(slug,nombre,telefono,metodo_pago,monto,reserva_items) values(slug,'group','','total',500,jsonb_build_array(jsonb_build_object('fecha',dia,'hora','11:45','servicio_id',svc,'equipo_id',a,'duracion',45,'capacidad',1,'precio',500))) returning id into parent;
 r:=public.confirmar_reserva_grupo_pago_seguro(parent,slug,'qa-group-conflict',500,'ARS');
 if r->>'status' is distinct from 'review' or exists(select 1 from public.turnos where grupo_reserva_id=parent) then raise exception 'group conflict not atomic %',r; end if;
 if (select payment_id from public.pagos_pendientes where id=parent) is distinct from 'qa-group-conflict' then raise exception 'group review checkout was not recorded atomically'; end if;
 insert into public.pagos_pendientes(slug,nombre,telefono,metodo_pago,monto,reserva_items) values(slug,'group-ok','','total',500,jsonb_build_array(jsonb_build_object('fecha',dia,'hora','13:00','servicio_id',svc,'equipo_id',a,'duracion',45,'capacidad',1,'precio',500))) returning id into group_ok;
 r:=public.confirmar_reserva_grupo_pago_seguro(group_ok,slug,'qa-group-success',500,'ARS');
 if r->>'status' is distinct from 'inserted' then raise exception 'group payment failed %',r; end if;
 r:=public.confirmar_reserva_grupo_pago_seguro(group_ok,slug,'qa-group-success',500,'ARS');
 if r->>'status' is distinct from 'duplicate' then raise exception 'group duplicate failed %',r; end if;
 if (select payment_id from public.pagos_pendientes where id=group_ok) is distinct from 'qa-group-success' then raise exception 'group checkout was not recorded atomically'; end if;
 -- Offer missing hold and repeated approval persist one review.
 r:=public.confirmar_pago_offer_seguro(slug,gen_random_uuid(),null,null,'qa-offer-missing',200,'ARS',null,null);
 if r->>'status' is distinct from 'review' then raise exception 'missing offer review failed %',r; end if;
 -- Real pending Offer is already counted, confirmation does not consume a second slot.
 insert into public.turnos(slug,nombre,fecha,hora,servicio_id,equipo_id,estado,browse_tipo,precio_cobrado,consumidor_id) values(slug,'offer',dia,'14:00',svc,a,'pendiente','offer',200,gen_random_uuid()) returning id into offer;
 r:=public.confirmar_pago_offer_seguro(slug,offer,(select consumidor_id from public.turnos where id=offer),null,'qa-offer-ok',200,'ARS',null,null);
 if r->>'status' is distinct from 'inserted' then raise exception 'offer confirmation failed %',r; end if;
 -- Legacy reprogramming is atomic with request state.
 insert into public.turnos(slug,nombre,fecha,hora,servicio_id,equipo_id,estado) values(slug,'move',dia,'15:00',svc,a,'confirmado') returning id into origin;
 insert into public.reprogramaciones(slug,turno_id,fecha_actual,hora_actual,fecha_propuesta,hora_propuesta) values(slug,origin,dia,'15:00',dia,'14:15') returning id into req;
 begin
   r:=public.resolver_reprogramacion_segura(slug,req,'aprobar',a,null,'confirmado',svc,45);
   raise exception 'legacy collision accepted';
 exception when raise_exception then if sqlerrm<>'Ese horario ya fue reservado. Elegí otro.' then raise; end if; end;
 if (select estado from public.reprogramaciones where id=req)<>'pendiente' or (select hora::time from public.turnos where id=origin)<>'15:00'::time then raise exception 'loss of source slot/request'; end if;
 r:=public.resolver_reprogramacion_segura(slug,req,'rechazar',a,null,'confirmado',svc,45);
 if r->>'estado' is distinct from 'rechazada' then raise exception 'legacy rejection failed'; end if;
 r:=public.resolver_reprogramacion_segura(slug,req,'aprobar',a,null,'confirmado',svc,45);
 if r->>'error' is distinct from 'cambio' then raise exception 'rejected request replay accepted'; end if;
 -- Exact membership-ticket group RPC: successful two bookings, retry and
 -- failing child must not consume tickets or reserve the earlier child.
 insert into public.consumidores default values returning id into client;
 insert into public.membresia_periodos(slug,consumidor_id,importe,nombre,servicios,productos,profesional_ids,vendedor_id,estado,payment_id,pagado_at,empieza_at,vence_at)
 values(slug,client,500,'QA',jsonb_build_object(svc::text,5),'{}',array[a,b],'negocio','activo','qa-membership',now(),now()-interval '1 day',now()+interval '30 days') returning id into period;
 insert into public.pagos_pendientes(slug,nombre,telefono,metodo_pago,monto,estado,consumidor_id,reserva_items)
 values(slug,'ticket-group','','total',0,'pendiente',client,jsonb_build_array(
   jsonb_build_object('fecha',dia,'hora','18:00','servicio_id',svc,'equipo_id',a,'duracion',45,'capacidad',1,'precio',0),
   jsonb_build_object('fecha',dia,'hora','19:00','servicio_id',svc,'equipo_id',a,'duracion',45,'capacidad',1,'precio',0))) returning id into ticket_parent;
 r:=to_jsonb(public.confirmar_grupo_con_tickets(ticket_parent,array[period,period]));
 if jsonb_array_length(r)<>2 then raise exception 'ticket group failed %',r; end if;
 r:=to_jsonb(public.confirmar_grupo_con_tickets(ticket_parent,array[period,period]));
 if jsonb_array_length(r)<>2 or (select count(*) from public.membresia_canje where periodo_id=period and turno_id is not null)<>2 then raise exception 'ticket retry duplicated'; end if;
 insert into public.pagos_pendientes(slug,nombre,telefono,metodo_pago,monto,estado,consumidor_id,reserva_items)
 values(slug,'ticket-conflict','','total',0,'pendiente',client,jsonb_build_array(
   jsonb_build_object('fecha',dia,'hora','20:00','servicio_id',svc,'equipo_id',a,'duracion',45,'capacidad',1,'precio',0),
   jsonb_build_object('fecha',dia,'hora','18:15','servicio_id',svc,'equipo_id',a,'duracion',45,'capacidad',1,'precio',0))) returning id into ticket_fail;
 begin
   perform public.confirmar_grupo_con_tickets(ticket_fail,array[period,period]);
   raise exception 'overlapping ticket group accepted';
 exception when raise_exception then if sqlerrm not in ('Un horario del carrito ya no está disponible','Ese horario ya fue reservado. Elegí otro.') then raise; end if; end;
 if (select count(*) from public.membresia_canje where periodo_id=period)<>2 or exists(select 1 from public.turnos where grupo_reserva_id=ticket_fail) then raise exception 'ticket partial rollback failed'; end if;
end $test$;
rollback;
