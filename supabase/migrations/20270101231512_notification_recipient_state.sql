-- A notification is shared business content; read/dismiss is private to a
-- recipient. Keep legacy notificaciones.leida as the initial baseline for
-- every viewer; never mutate that column or delete a notification from panel.
create table if not exists public.notificaciones_estado_destinatario (
  notificacion_id uuid not null references public.notificaciones(id) on delete cascade,
  destinatario text not null check (destinatario = 'owner' or destinatario ~ '^empleado:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}),
  leida boolean not null default true,
  oculta boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (notificacion_id, destinatario)
);

alter table public.notificaciones_estado_destinatario enable row level security;
revoke all on table public.notificaciones_estado_destinatario from public, anon, authenticated, service_role;
grant select, insert, update on table public.notificaciones_estado_destinatario to service_role;

-- The API supplies these scope values from requireAuth, never from a client.
-- An owner is the unique owner of the notification's business; all employees,
-- including branch admins, share a stable personal identity by equipo UUID.
-- Branch scope decides visibility only, not recipient identity. This is a
-- SECURITY INVOKER function callable solely by the server's service role.
create or replace function public.panel_notificaciones_destinatario(
  p_slug text,
  p_employee uuid,
  p_branch text,
  p_action text,
  p_id uuid,
  p_count_only boolean
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_recipient text;
  v_result jsonb;
  v_affected integer;
begin
  if p_slug is null or p_slug = '' or
     (p_branch is not null and (p_employee is null or p_branch = '')) or
     p_action is null or p_action not in ('list', 'read', 'read_all', 'hide') or
     ((p_action in ('read', 'hide')) <> (p_id is not null))
  then
    raise exception 'Invalid notification scope/action' using errcode = '22023';
  end if;
  v_recipient := case when p_employee is null then 'owner' else 'empleado:' || p_employee::text end;

  if p_action = 'list' and coalesce(p_count_only, false) then
    select jsonb_build_object('success', true, 'no_leidas', count(*))
      into v_result
      from public.notificaciones n
      left join public.notificaciones_estado_destinatario s
        on s.notificacion_id = n.id and s.destinatario = v_recipient
      where n.slug = p_slug
        and (case
          when p_branch is not null then n.data->>'sucursal_id' = p_branch
          when p_employee is not null then n.data->>'equipo_id' = p_employee::text
          else true
        end)
        and not coalesce(s.oculta, false)
        and not coalesce(s.leida, n.leida);
    return v_result;
  end if;

  if p_action = 'list' then
    -- Filter hidden rows before taking the first 50. Fetch the payload for
    -- those rows only; count unread across the complete visible scope. Both
    -- list and unread counter are from one database statement snapshot.
    with visibles as materialized (
      select n.id, n.created_at, coalesce(s.leida, n.leida) as leida
      from public.notificaciones n
      left join public.notificaciones_estado_destinatario s
        on s.notificacion_id = n.id and s.destinatario = v_recipient
      where n.slug = p_slug
        and (case
          when p_branch is not null then n.data->>'sucursal_id' = p_branch
          when p_employee is not null then n.data->>'equipo_id' = p_employee::text
          else true
        end)
        and not coalesce(s.oculta, false)
    ), pagina as (
      select v.id, v.created_at, v.leida
      from visibles v order by v.created_at desc nulls last, v.id desc limit 50
    )
    select jsonb_build_object(
      'success', true,
      'no_leidas', (select count(*) from visibles where not leida),
      'notificaciones', coalesce((
        select jsonb_agg(to_jsonb(n) || jsonb_build_object('leida', p.leida)
                         order by p.created_at desc nulls last, p.id desc)
        from pagina p join public.notificaciones n on n.id = p.id
      ), '[]'::jsonb)
    ) into v_result;
    return v_result;
  end if;

  if p_action = 'read_all' then
    insert into public.notificaciones_estado_destinatario as state
      (notificacion_id, destinatario, leida, oculta)
    select n.id, v_recipient, true, false
    from public.notificaciones n
    left join public.notificaciones_estado_destinatario s
      on s.notificacion_id = n.id and s.destinatario = v_recipient
    where n.slug = p_slug
      and (case
        when p_branch is not null then n.data->>'sucursal_id' = p_branch
        when p_employee is not null then n.data->>'equipo_id' = p_employee::text
        else true
      end)
      and not coalesce(s.oculta, false)
      and not coalesce(s.leida, n.leida)
    order by n.id
    on conflict (notificacion_id, destinatario) do update
      set leida = true, oculta = state.oculta or excluded.oculta, updated_at = now();
    return jsonb_build_object('success', true);
  end if;

  -- Read and hide are idempotent. A read racing a hide can NEVER unhide.
  -- Authorize via the parent notification in the same INSERT statement;
  -- out-of-scope IDs cannot acquire state rows even if the caller knows UUID.
  insert into public.notificaciones_estado_destinatario as state
    (notificacion_id, destinatario, leida, oculta)
  select n.id, v_recipient, true, p_action = 'hide'
  from public.notificaciones n
  where n.id = p_id and n.slug = p_slug
    and (case
      when p_branch is not null then n.data->>'sucursal_id' = p_branch
      when p_employee is not null then n.data->>'equipo_id' = p_employee::text
      else true
    end)
  on conflict (notificacion_id, destinatario) do update
    set leida = true, oculta = state.oculta or excluded.oculta, updated_at = now();
  get diagnostics v_affected = row_count;
  if v_affected = 0 then
    return jsonb_build_object('success', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('success', true);
end;
$function$;

revoke all on function public.panel_notificaciones_destinatario(text,uuid,text,text,uuid,boolean) from public, anon, authenticated;
grant execute on function public.panel_notificaciones_destinatario(text,uuid,text,text,uuid,boolean) to service_role;
),
  leida boolean not null default true,
  oculta boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (notificacion_id, destinatario)
);

alter table public.notificaciones_estado_destinatario enable row level security;
revoke all on table public.notificaciones_estado_destinatario from public, anon, authenticated;
grant select, insert, update on table public.notificaciones_estado_destinatario to service_role;

-- The API supplies these scope values from requireAuth, never from a client.
-- An owner is the unique owner of the notification's business; all employees,
-- including branch admins, share a stable personal identity by equipo UUID.
-- Branch scope decides visibility only, not recipient identity. This is a
-- SECURITY INVOKER function callable solely by the server's service role.
create or replace function public.panel_notificaciones_destinatario(
  p_slug text,
  p_employee uuid,
  p_branch text,
  p_action text,
  p_id uuid,
  p_count_only boolean
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_recipient text;
  v_result jsonb;
  v_affected integer;
begin
  if p_slug is null or p_slug = '' or
     (p_branch is not null and (p_employee is null or p_branch = '')) or
     p_action is null or p_action not in ('list', 'read', 'read_all', 'hide') or
     ((p_action in ('read', 'hide')) <> (p_id is not null))
  then
    raise exception 'Invalid notification scope/action' using errcode = '22023';
  end if;
  v_recipient := case when p_employee is null then 'owner' else 'empleado:' || p_employee::text end;

  if p_action = 'list' and coalesce(p_count_only, false) then
    select jsonb_build_object('success', true, 'no_leidas', count(*))
      into v_result
      from public.notificaciones n
      left join public.notificaciones_estado_destinatario s
        on s.notificacion_id = n.id and s.destinatario = v_recipient
      where n.slug = p_slug
        and (case
          when p_branch is not null then n.data->>'sucursal_id' = p_branch
          when p_employee is not null then n.data->>'equipo_id' = p_employee::text
          else true
        end)
        and not coalesce(s.oculta, false)
        and not coalesce(s.leida, n.leida);
    return v_result;
  end if;

  if p_action = 'list' then
    -- Filter hidden rows before taking the first 50. Fetch the payload for
    -- those rows only; count unread across the complete visible scope. Both
    -- list and unread counter are from one database statement snapshot.
    with visibles as materialized (
      select n.id, n.created_at, coalesce(s.leida, n.leida) as leida
      from public.notificaciones n
      left join public.notificaciones_estado_destinatario s
        on s.notificacion_id = n.id and s.destinatario = v_recipient
      where n.slug = p_slug
        and (case
          when p_branch is not null then n.data->>'sucursal_id' = p_branch
          when p_employee is not null then n.data->>'equipo_id' = p_employee::text
          else true
        end)
        and not coalesce(s.oculta, false)
    ), pagina as (
      select v.id, v.created_at, v.leida
      from visibles v order by v.created_at desc nulls last, v.id desc limit 50
    )
    select jsonb_build_object(
      'success', true,
      'no_leidas', (select count(*) from visibles where not leida),
      'notificaciones', coalesce((
        select jsonb_agg(to_jsonb(n) || jsonb_build_object('leida', p.leida)
                         order by p.created_at desc nulls last, p.id desc)
        from pagina p join public.notificaciones n on n.id = p.id
      ), '[]'::jsonb)
    ) into v_result;
    return v_result;
  end if;

  if p_action = 'read_all' then
    insert into public.notificaciones_estado_destinatario as state
      (notificacion_id, destinatario, leida, oculta)
    select n.id, v_recipient, true, false
    from public.notificaciones n
    left join public.notificaciones_estado_destinatario s
      on s.notificacion_id = n.id and s.destinatario = v_recipient
    where n.slug = p_slug
      and (case
        when p_branch is not null then n.data->>'sucursal_id' = p_branch
        when p_employee is not null then n.data->>'equipo_id' = p_employee::text
        else true
      end)
      and not coalesce(s.oculta, false)
      and not coalesce(s.leida, n.leida)
    order by n.id
    on conflict (notificacion_id, destinatario) do update
      set leida = true, oculta = state.oculta or excluded.oculta, updated_at = now();
    return jsonb_build_object('success', true);
  end if;

  -- Read and hide are idempotent. A read racing a hide can NEVER unhide.
  -- Authorize via the parent notification in the same INSERT statement;
  -- out-of-scope IDs cannot acquire state rows even if the caller knows UUID.
  insert into public.notificaciones_estado_destinatario as state
    (notificacion_id, destinatario, leida, oculta)
  select n.id, v_recipient, true, p_action = 'hide'
  from public.notificaciones n
  where n.id = p_id and n.slug = p_slug
    and (case
      when p_branch is not null then n.data->>'sucursal_id' = p_branch
      when p_employee is not null then n.data->>'equipo_id' = p_employee::text
      else true
    end)
  on conflict (notificacion_id, destinatario) do update
    set leida = true, oculta = state.oculta or excluded.oculta, updated_at = now();
  get diagnostics v_affected = row_count;
  if v_affected = 0 then
    return jsonb_build_object('success', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('success', true);
end;
$function$;

revoke all on function public.panel_notificaciones_destinatario(text,uuid,text,text,uuid,boolean) from public, anon, authenticated;
grant execute on function public.panel_notificaciones_destinatario(text,uuid,text,text,uuid,boolean) to service_role;
