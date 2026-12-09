create table public.finanzas_cierres_caja (
  slug text not null references public.usuarios(slug) on update cascade on delete cascade,
  alcance text not null,
  fecha date not null,
  fondo_centavos bigint not null check (fondo_centavos between 0 and 100000000000),
  entradas_centavos bigint not null check (entradas_centavos between 0 and 100000000000),
  salidas_centavos bigint not null check (salidas_centavos between 0 and 100000000000),
  contado_centavos bigint not null check (contado_centavos between 0 and 100000000000),
  cobros jsonb not null check (jsonb_typeof(cobros) = 'object'),
  cerrado_at timestamptz not null default now(),
  primary key (slug, alcance, fecha)
);

alter table public.finanzas_cierres_caja enable row level security;
revoke all on public.finanzas_cierres_caja from public, anon, authenticated;
grant select, insert on public.finanzas_cierres_caja to service_role;

create index turnos_caja_cobros_por_fecha
  on public.turnos (slug, fecha_pago, id)
  where pago_estado = 'aprobado' and monto_pagado > 0;
