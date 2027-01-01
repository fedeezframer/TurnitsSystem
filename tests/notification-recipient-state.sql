-- Run only against staging or local QA, in a transaction with no fixture retention.
begin;
do $$
declare
  slug_a text := 'qa-notif-' || replace(gen_random_uuid()::text, '-', '');
  slug_b text := 'qa-notif-' || replace(gen_random_uuid()::text, '-', '');
  ana uuid := gen_random_uuid();
  bob uuid := gen_random_uuid();
  cara uuid := gen_random_uuid();
  turn_id uuid := gen_random_uuid();
  legacy_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  branch_b_id uuid := gen_random_uuid();
  older_id uuid := gen_random_uuid();
  newest_id uuid;
  r jsonb;
  i integer;
begin
  if has_table_privilege('anon', 'public.notificaciones_estado_destinatario', 'SELECT')
    or has_table_privilege('authenticated', 'public.notificaciones_estado_destinatario', 'SELECT')
    or has_table_privilege('authenticated', 'public.notificaciones_estado_destinatario', 'UPDATE')
    or has_function_privilege('anon', 'public.panel_notificaciones_destinatario(text,uuid,text,text,uuid,boolean)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.panel_notificaciones_destinatario(text,uuid,text,text,uuid,boolean)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.panel_notificaciones_destinatario(text,uuid,text,text,uuid,boolean)', 'EXECUTE')
    or not (select relrowsecurity from pg_class where oid = 'public.notificaciones_estado_destinatario'::regclass)
  then raise exception 'Notification state grant/RLS failed'; end if;

  insert into public.usuarios(email,password,business_name,slug)
    values (slug_a||'@example.invalid','qa-only','Notification audit A',slug_a),
           (slug_b||'@example.invalid','qa-only','Notification audit B',slug_b);
  insert into public.notificaciones(id,slug,tipo,titulo,mensaje,leida,data,created_at) values
    (turn_id,slug_a,'sistema','QA turn','QA',false,jsonb_build_object('equipo_id',ana,'sucursal_id','branch-a'),now()),
    (legacy_id,slug_a,'sistema','QA legacy read','QA',true,jsonb_build_object('equipo_id',ana,'sucursal_id','branch-a'),now()),
    (branch_b_id,slug_a,'sistema','QA different branch','QA',false,jsonb_build_object('equipo_id',cara,'sucursal_id','branch-b'),now()),
    (other_id,slug_b,'sistema','QA different business','QA',false,jsonb_build_object('equipo_id',ana,'sucursal_id','branch-a'),now()),
    (older_id,slug_a,'sistema','QA older','QA',false,jsonb_build_object('equipo_id',ana,'sucursal_id','branch-a'),now()-interval '1 day');

  -- Legacy read fallback is all recipients' baseline.
  r := public.panel_notificaciones_destinatario(slug_a,ana,null,'list',null,false);
  if (r->>'no_leidas')::int <> 2 or not exists (
    select 1 from jsonb_array_elements(r->'notificaciones') x where x->>'id'=legacy_id::text and (x->>'leida')::boolean
  ) then raise exception 'Legacy baseline mismatch: %', r; end if;

  perform public.panel_notificaciones_destinatario(slug_a,ana,null,'read',turn_id,false);
  if (public.panel_notificaciones_destinatario(slug_a,ana,null,'list',null,true)->>'no_leidas')::int <> 1
   or (public.panel_notificaciones_destinatario(slug_a,bob,'branch-a','list',null,true)->>'no_leidas')::int <> 2
   or (public.panel_notificaciones_destinatario(slug_a,null,null,'list',null,true)->>'no_leidas')::int < 3
  then raise exception 'Employee read propagated to another recipient'; end if;

  perform public.panel_notificaciones_destinatario(slug_a,ana,null,'hide',turn_id,false);
  perform public.panel_notificaciones_destinatario(slug_a,ana,null,'read',turn_id,false);
  perform public.panel_notificaciones_destinatario(slug_a,ana,null,'read_all',null,false);
  r := public.panel_notificaciones_destinatario(slug_a,ana,'branch-a','list',null,false);
  if (r->>'no_leidas')::int <> 0 or exists (
    select 1 from jsonb_array_elements(r->'notificaciones') x where x->>'id'=turn_id::text
  ) then raise exception 'Hidden state reopened or not carried to branch role'; end if;
  if not exists (select 1 from public.notificaciones where id=turn_id and not leida) then
    raise exception 'Shared notification was deleted/marked'; end if;
  r := public.panel_notificaciones_destinatario(slug_a,bob,'branch-a','list',null,false);
  if (r->>'no_leidas')::int <> 2 or not exists (
    select 1 from jsonb_array_elements(r->'notificaciones') x where x->>'id'=turn_id::text
  ) then raise exception 'Other branch administrator affected'; end if;
  perform public.panel_notificaciones_destinatario(slug_a,bob,'branch-a','hide',turn_id,false);
  perform public.panel_notificaciones_destinatario(slug_a,bob,'branch-a','read_all',null,false);
  r := public.panel_notificaciones_destinatario(slug_a,null,null,'list',null,false);
  if not exists (select 1 from jsonb_array_elements(r->'notificaciones') x where x->>'id'=turn_id::text and not (x->>'leida')::boolean) then
    raise exception 'Branch action affected owner'; end if;

  -- A known notification ID does not bypass the resolved business, employee or branch scope.
  if public.panel_notificaciones_destinatario(slug_a,ana,null,'hide',other_id,false)->>'code' is distinct from 'not_found'
    or public.panel_notificaciones_destinatario(slug_a,bob,null,'read',turn_id,false)->>'code' is distinct from 'not_found'
    or public.panel_notificaciones_destinatario(slug_a,bob,'branch-a','hide',branch_b_id,false)->>'code' is distinct from 'not_found'
    or public.panel_notificaciones_destinatario(slug_a,null,null,'hide',other_id,false)->>'code' is distinct from 'not_found'
  then raise exception 'Cross-scope mutation permitted'; end if;

  -- Owner hide cannot affect any employee, and the original business row survives.
  perform public.panel_notificaciones_destinatario(slug_a,null,null,'hide',branch_b_id,false);
  r := public.panel_notificaciones_destinatario(slug_a,cara,null,'list',null,false);
  if (r->>'no_leidas')::int <> 1 or jsonb_array_length(r->'notificaciones') <> 1 then
    raise exception 'Owner hide affected employee'; end if;

  -- Insert 60 newer notifications and hide them only for Ana. The old visible
  -- item must still be returned despite the nominal 50-row page limit.
  for i in 1..60 loop
    newest_id := gen_random_uuid();
    insert into public.notificaciones(id,slug,tipo,titulo,mensaje,leida,data,created_at)
      values (newest_id,slug_a,'sistema','QA pagination','QA',false,jsonb_build_object('equipo_id',ana,'sucursal_id','branch-a'),now()+i*interval '1 minute');
    perform public.panel_notificaciones_destinatario(slug_a,ana,null,'hide',newest_id,false);
  end loop;
  r := public.panel_notificaciones_destinatario(slug_a,ana,null,'list',null,false);
  if (r->>'no_leidas')::int <> 0 or jsonb_array_length(r->'notificaciones') <> 2 or not exists (
    select 1 from jsonb_array_elements(r->'notificaciones') x where x->>'id'=older_id::text
  ) then raise exception 'Hidden notifications displaced visible page'; end if;
  r := public.panel_notificaciones_destinatario(slug_a,null,null,'list',null,false);
  if jsonb_array_length(r->'notificaciones') <> 50
    or (r->>'no_leidas')::int <> (public.panel_notificaciones_destinatario(slug_a,null,null,'list',null,true)->>'no_leidas')::int
    or (r->>'no_leidas')::int < 62
  then raise exception 'Owner page limit or exact unread mismatch'; end if;
  if (select count(*) from public.notificaciones where slug=slug_a and titulo='QA pagination' and not leida) <> 60 then
    raise exception 'Recipient hides modified the shared legacy baseline'; end if;
end $$;
rollback;
