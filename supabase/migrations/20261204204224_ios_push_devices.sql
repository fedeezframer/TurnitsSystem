create table public.ios_push_devices (
  token text primary key,
  slug text not null,
  equipo_id uuid references public.equipo(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create index ios_push_devices_slug_equipo_idx on public.ios_push_devices (slug, equipo_id);
alter table public.ios_push_devices enable row level security;
revoke all on public.ios_push_devices from anon, authenticated;
grant select, insert, update, delete on public.ios_push_devices to service_role;
