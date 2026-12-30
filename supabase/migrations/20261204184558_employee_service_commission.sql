alter table public.equipo
  add column comision_por_servicio numeric(5,2)
  check (comision_por_servicio between 0 and 100);
