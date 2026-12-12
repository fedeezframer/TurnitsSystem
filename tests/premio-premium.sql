-- Ejecutar en un entorno aislado con las funciones instaladas y tablas de prueba.
begin;
do $$
declare
  u uuid := gen_random_uuid();
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  r jsonb;
  fin date;
begin
  insert into usuarios(id,slug,plan,estado_suscripcion,fecha_vencimiento) values(u,'demo','premium','activo',hoy);
  insert into referidos(invitado_slug) values('demo');
  r := adjudicar_referido('demo',30);
  assert r->>'reservado'='true';
  assert adjudicar_referido('demo',30) is null;
  assert (select plan='premium' and fecha_vencimiento=hoy from usuarios where id=u);
  begin
    perform canjear_basico_referido(u);
    assert false;
  exception when raise_exception then assert sqlerrm like 'Tu plan sigue%'; end;
  update usuarios set fecha_vencimiento=hoy+30 where id=u;
  assert exists(select 1 from premios_basico_pendientes where usuario_id=u);
  update usuarios set estado_suscripcion='suspendido',fecha_vencimiento=hoy-1 where id=u;
  insert into compras_planes values(u,'pending',null);
  begin
    perform canjear_basico_referido(u,true);
    assert false;
  exception when raise_exception then assert sqlerrm like 'Hay una compra%'; end;
  delete from compras_planes where usuario_id=u;
  insert into renovaciones_automaticas values(u,'authorized');
  assert canjear_basico_referido(u,true)=hoy+29;
  begin
    perform canjear_basico_referido(u);
    assert false;
  exception when raise_exception then assert sqlerrm like 'Hay una renovación%'; end;
  update renovaciones_automaticas set estado='cancelled' where usuario_id=u;
  fin := canjear_basico_referido(u);
  assert fin=hoy+29;
  assert (select plan='basico' and premium_promo and estado_suscripcion='activo' from usuarios where id=u);
  assert not exists(select 1 from premios_basico_pendientes where usuario_id=u);
  update usuarios set plan='premium',fecha_vencimiento=hoy-1 where id=u;
  begin
    perform canjear_basico_referido(u);
    assert false;
  exception when raise_exception then assert sqlerrm like 'No tenés%'; end;
  insert into plan_cancelaciones_programadas values(u,'premium',hoy-1);
  insert into premios_basico_pendientes(usuario_id,dias) values(u,30);
  assert finalizar_cancelacion_plan(u);
  assert not finalizar_cancelacion_plan(u);
  assert (select plan='basico' and fecha_vencimiento=hoy+29 from usuarios where id=u);
  update usuarios set plan='premium',fecha_vencimiento=hoy-1 where id=u;
  insert into plan_cancelaciones_programadas values(u,'premium',hoy-1);
  assert finalizar_cancelacion_plan(u);
  assert (select plan='gratis' from usuarios where id=u);
end $$;
rollback;
