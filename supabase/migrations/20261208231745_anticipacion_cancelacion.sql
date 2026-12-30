alter table public.usuarios
  add column anticipacion_cancelacion_minutos integer not null default 1440
  constraint usuarios_anticipacion_cancelacion_rango
    check (anticipacion_cancelacion_minutos between 1 and 43200);
