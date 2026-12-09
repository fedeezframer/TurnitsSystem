alter table public.turnos add column ausente boolean not null default false;

create table public.analisis_costos_servicio (
    servicio_id uuid primary key references public.servicios(id) on delete cascade,
    costo numeric(12,2) check (costo >= 0)
);

alter table public.analisis_costos_servicio enable row level security;
revoke all on public.analisis_costos_servicio from public, anon, authenticated;
grant select, insert, update on public.analisis_costos_servicio to service_role;
