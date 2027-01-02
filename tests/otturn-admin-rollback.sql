begin;
set local role service_role;
do $test$
declare uid uuid; slug text:='qa-admin-'||gen_random_uuid(); dia date:=current_date+1; weekday text; h text:=repeat('a',64); n uuid; n2 uuid; p jsonb; e jsonb; r jsonb; teamid uuid; ownerid uuid; svc uuid; src uuid; original jsonb;
begin
 weekday:=(array['domingo','lunes','martes','miercoles','jueves','viernes','sabado'])[extract(dow from dia)::integer+1];
 insert into public.usuarios(slug,plan,horarios) values(slug,'basico',jsonb_build_object(weekday,jsonb_build_object('activo',true,'jornada',jsonb_build_array('09:00','18:00'),'descanso',jsonb_build_array('12:00','13:00')))) returning id into uid;
 insert into public.equipo(slug,nombre,"es_dueño",rol) values(slug,'Owner',true,'dueño') returning id into ownerid;
 n:=gen_random_uuid();p:=jsonb_build_object('dia',weekday,'fecha',dia,'nuevaExcepcion',jsonb_build_object('fecha',dia,'type','block'));
 e:=jsonb_build_object('horarioDia',(select horarios->weekday from public.usuarios where id=uid),'excepcionesDia','[]'::jsonb);
 r:=public.otturn_admin_aplicar(uid,slug,n,'bloquear_dia',p,e,h,null);
 if r->>'status' is distinct from 'aplicado' then raise exception 'block failed %',r; end if;
 r:=public.otturn_admin_aplicar(uid,slug,n,'bloquear_dia',p,e,h,null);
 if r->>'status' is distinct from 'repetido' then raise exception 'block replay failed %',r; end if;
 n2:=gen_random_uuid();
 r:=public.otturn_admin_aplicar(uid,slug,n2,'bloquear_dia',p,e,h,null);
 if r->>'error' is distinct from 'cambio' then raise exception 'stale exception accepted %',r; end if;
 e:=jsonb_build_object('horarioDia',(select horarios->weekday from public.usuarios where id=uid),'excepcionesDia',(select excepciones from public.usuarios where id=uid));
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'desbloquear_dia',p||jsonb_build_object('nuevaExcepcion',null),e,h,null);
 if r->>'status' is distinct from 'aplicado' or (select excepciones from public.usuarios where id=uid)<>'[]'::jsonb then raise exception 'unblock failed %',r; end if;
 -- The old signed nonce cannot reapply after another explicit change.
 perform public.otturn_admin_aplicar(uid,slug,n,'bloquear_dia',p,e,h,null);
 if (select excepciones from public.usuarios where id=uid)<>'[]'::jsonb then raise exception 'ABA replay applied again'; end if;
 e:=jsonb_build_object('horarioDia',(select horarios->weekday from public.usuarios where id=uid));
 p:=jsonb_build_object('dia',weekday,'nuevoHorario',jsonb_build_object('activo',true,'jornada',jsonb_build_array('10:00','17:00'),'descanso',jsonb_build_array('12:00','13:00')));
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'cambiar_horario_semanal',p,e,h,null);
 if r->>'status' is distinct from 'aplicado' then raise exception 'weekly failed %',r; end if;
 -- Team quota includes legacy direct writer and existing non-owner rows.
 n:=gen_random_uuid();
 r:=public.otturn_admin_aplicar(uid,slug,n,'crear_colaborador',jsonb_build_object('nombre','QA','apellido','One'),'{}',h,null);
 if r->>'status' is distinct from 'aplicado' then raise exception 'create failed %',r; end if;
 if not exists(select 1 from public.equipo where id=n and rol='colaborador' and login_email is null and not login_activado and not puede_crear_servicios) then raise exception 'collaborator permissions wrong'; end if;
 perform public.otturn_admin_aplicar(uid,slug,n,'crear_colaborador',jsonb_build_object('nombre','QA','apellido','One'),'{}',h,null);
 insert into public.equipo(slug,nombre,"es_dueño") values(slug,'Legacy',false) returning id into teamid;
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'crear_colaborador',jsonb_build_object('nombre','Third'),'{}',h,null);
 if r->>'error' is distinct from 'limite_equipo' then raise exception 'quota failed %',r; end if;
 begin
   insert into public.equipo(slug,nombre,"es_dueño") values(slug,'Legacy extra',false);
   raise exception 'global quota missing';
 exception when raise_exception then if sqlerrm<>'Límite de equipo Básico: 2 colaboradores.' then raise; end if; end;
 e:=(select jsonb_build_object('nombre',nombre,'apellido',apellido,'activo',activo,'es_dueño',"es_dueño") from public.equipo where id=ownerid);
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'pausar_profesional',jsonb_build_object('id',ownerid),e,h,null);
 if r->>'error' is distinct from 'titular' then raise exception 'owner pause accepted'; end if;
 e:=(select jsonb_build_object('nombre',nombre,'apellido',apellido,'activo',activo,'es_dueño',"es_dueño") from public.equipo where id=teamid);
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'pausar_profesional',jsonb_build_object('id',teamid),e,h,null);
 if r->>'status' is distinct from 'aplicado' or (select activo from public.equipo where id=teamid) then raise exception 'pause failed'; end if;
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'renombrar_profesional',jsonb_build_object('id',teamid,'nombre','New'),e,h,null);
 if r->>'error' is distinct from 'cambio' then raise exception 'stale team accepted'; end if;
 -- Waitlist source, channel, exact delete and durable replay after deletion.
 insert into public.servicios(slug,nombre) values(slug,'QA Servicio') returning id into svc;
 insert into public.turnos(slug,nombre,apellido,email,telefono,fecha,hora,estado) values(slug,'Cliente','QA','qa@example.invalid','+54 9 1234567890',dia,'09:00','confirmado') returning id into src;
 original:=(select jsonb_build_object('nombre',nombre,'apellido',apellido,'email',email,'telefono',telefono) from public.turnos where id=src);
 p:=jsonb_build_object('dia',weekday,'fecha',dia,'servicio_id',svc,'fuente_id',src,'nombre','Cliente QA','canal','ambos');
 e:=jsonb_build_object('horarioDia',(select horarios->weekday from public.usuarios where id=uid),'excepcionesDia','[]'::jsonb);
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'agregar_lista_espera',p,e,h,jsonb_build_object('original',original,'email','bad@example.invalid','telefono','5491234567890'));
 if r->>'error' is distinct from 'invalida' then raise exception 'contact fabrication accepted %',r; end if;
 n:=gen_random_uuid();
 r:=public.otturn_admin_aplicar(uid,slug,n,'agregar_lista_espera',p,e,h,jsonb_build_object('original',original,'email','qa@example.invalid','telefono','5491234567890'));
 if r->>'status' is distinct from 'aplicado' then raise exception 'waitlist add failed %',r; end if;
 e:=(select jsonb_build_object('fila',jsonb_build_object('nombre',nombre,'fecha',fecha,'servicio_id',servicio_id,'estado',estado,'canal_aviso',canal_aviso)) from public.lista_espera where id=n);
 r:=public.otturn_admin_aplicar(uid,slug,gen_random_uuid(),'quitar_lista_espera',jsonb_build_object('id',n),e,h,jsonb_build_object('original',jsonb_build_object('email','qa@example.invalid','telefono','5491234567890')));
 if r->>'status' is distinct from 'aplicado' or exists(select 1 from public.lista_espera where id=n) then raise exception 'waitlist delete failed %',r; end if;
 r:=public.otturn_admin_aplicar(uid,slug,n,'agregar_lista_espera',p,'{}',h,null);
 if r->>'status' is distinct from 'repetido' or exists(select 1 from public.lista_espera where id=n) then raise exception 'waitlist old nonce resurrected entry %',r; end if;
end $test$;
rollback;
