-- Card + Checkout Pro purchase state. Legacy purchases retain null state/medio.
alter table public.creditos_manuales_compras
    add column if not exists medio text check (medio in ('mercadopago','tarjeta')),
    add column if not exists estado text check (estado in ('nuevo','procesando','pending','unknown','approved','rejected','cancelled','refunded','charged_back')),
    add column if not exists preference_id text,
    add column if not exists payment_url text;
create unique index if not exists creditos_manuales_compra_activa
    on public.creditos_manuales_compras(usuario_id)
    where estado in ('nuevo','procesando','pending','unknown');
