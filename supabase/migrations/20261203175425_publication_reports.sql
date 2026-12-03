create table public.publication_reports (
  id uuid primary key default gen_random_uuid(),
  business_slug text not null check (business_slug ~ '^[a-z0-9_-]{1,100}$'),
  photo_url text not null check (length(photo_url) between 1 and 2048),
  reason text not null check (reason in ('inapropiado', 'privacidad', 'enganoso', 'otro')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index publication_reports_pending_idx
  on public.publication_reports (created_at)
  where reviewed_at is null;

alter table public.publication_reports enable row level security;
revoke all on public.publication_reports from anon, authenticated;
grant select, insert, update on public.publication_reports to service_role;
