create table public.apple_login_accounts (
  apple_sub text primary key,
  slug text not null,
  usuario_id uuid unique references public.usuarios(id) on delete cascade,
  equipo_id uuid unique references public.equipo(id) on delete cascade,
  refresh_token_encrypted text not null,
  linked_at timestamptz not null default now(),
  constraint apple_login_exactly_one_account check (num_nonnulls(usuario_id, equipo_id) = 1)
);

create index apple_login_accounts_slug_idx on public.apple_login_accounts (slug);
alter table public.apple_login_accounts enable row level security;
revoke all on public.apple_login_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.apple_login_accounts to service_role;
