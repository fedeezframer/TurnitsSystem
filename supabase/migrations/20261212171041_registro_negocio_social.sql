create function public.registrar_negocio_social(p_usuario jsonb, p_proveedor text, p_sub text, p_refresh text)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  columnas text;
  valores text;
  cuenta public.usuarios;
begin
  if p_proveedor not in ('apple', 'google') or coalesce(p_sub, '') = '' or
     (p_proveedor = 'apple' and coalesce(p_refresh, '') = '') then
    raise exception 'Identidad social inválida';
  end if;

  if exists (
    select 1 from jsonb_object_keys(p_usuario) as campo
    where campo not in (
      'nombre_persona', 'apellido', 'email', 'telefono', 'business_name', 'rubro',
      'modo_agenda', 'slug', 'password', 'plan', 'metodo_pago', 'porcentaje_sena',
      'excepciones', 'activo', 'email_verificado', 'estado_suscripcion',
      'fecha_vencimiento', 'horarios', 'duracion_turno'
    )
  ) then raise exception 'Campo de registro inválido'; end if;

  select string_agg(format('%I', campo), ', '), string_agg(format('entrada.%I', campo), ', ')
    into columnas, valores from jsonb_object_keys(p_usuario) as campo;
  execute format(
    'insert into public.usuarios (%s) select %s from jsonb_populate_record(null::public.usuarios, $1) as entrada returning *',
    columnas, valores
  ) into strict cuenta using p_usuario;

  if p_proveedor = 'apple' then
    insert into public.apple_login_accounts (apple_sub, slug, usuario_id, refresh_token_encrypted)
      values (p_sub, cuenta.slug, cuenta.id, p_refresh);
  else
    insert into public.google_login_accounts (google_sub, usuario_id)
      values (p_sub, cuenta.id);
  end if;

  return jsonb_build_object(
    'id', cuenta.id, 'slug', cuenta.slug, 'business_name', cuenta.business_name,
    'email', cuenta.email, 'nombre_persona', cuenta.nombre_persona, 'plan', cuenta.plan,
    'estado_suscripcion', cuenta.estado_suscripcion, 'fecha_vencimiento', cuenta.fecha_vencimiento
  );
end;
$$;

revoke all on function public.registrar_negocio_social(jsonb,text,text,text) from public, anon, authenticated;
grant execute on function public.registrar_negocio_social(jsonb,text,text,text) to service_role;
