alter table public.turnos
  drop constraint turnos_ajuste_cobro_valido,
  add constraint turnos_ajuste_cobro_valido check (
    ajuste_cobro is null or (
      jsonb_typeof(ajuste_cobro) = 'object'
      and ajuste_cobro ? 'tipo'
      and jsonb_typeof(ajuste_cobro->'tipo') = 'string'
      and ajuste_cobro->>'tipo' in ('sena', 'total', 'otro', 'sin_cobro')
      and ajuste_cobro ? 'centavos'
      and jsonb_typeof(ajuste_cobro->'centavos') = 'number'
      and (ajuste_cobro->>'centavos') ~ '^[0-9]{1,12}$'
    )
  );
