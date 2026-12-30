alter table public.turnos add column liberado_at timestamptz;

create index turnos_horarios_liberados_idx on public.turnos (slug, fecha, hora)
  where estado = 'cancelado' and liberado_at is not null;

create function public.turnos_registrar_horario_liberado()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.estado in ('confirmado', 'pendiente') and new.estado = 'cancelado' then
    new.liberado_at := statement_timestamp();
  elsif new.estado <> 'cancelado' then
    new.liberado_at := null;
  end if;
  return new;
end
$$;

revoke execute on function public.turnos_registrar_horario_liberado() from public, anon, authenticated;

create trigger turnos_registrar_horario_liberado before update of estado on public.turnos
for each row execute function public.turnos_registrar_horario_liberado();
