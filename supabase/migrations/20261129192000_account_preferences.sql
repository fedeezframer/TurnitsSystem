create table public.account_preferences (
  usuario_id uuid primary key references public.usuarios(id) on delete cascade,
  notifications jsonb not null default '{"enabled":true,"bookings":true,"recommendations":true,"system":true}'::jsonb,
  appearance jsonb not null default '{"theme":"light","large_text":false,"font":"system","high_contrast":false}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.account_preferences enable row level security;
revoke all on public.account_preferences from public, anon, authenticated;
grant select, insert, update on public.account_preferences to service_role;
