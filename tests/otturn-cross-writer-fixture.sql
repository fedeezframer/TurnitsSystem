-- Additional synthetic schema for global capacity tests; no real data.
alter table public.turnos add column payment_id text unique,
 add column stock_pago_id uuid,
 add column consumidor_id uuid,
 add column comision_mp numeric,
 add column comision_plataforma numeric,
 add column moneda text,
 add column tc_elegible boolean default true,
 add column grupo_reserva_id uuid,
 add column grupo_reserva_orden integer;
alter table public.usuarios add column porcentaje_sena numeric default 30;
alter table public.servicios add column activo boolean default true;
alter table public.equipo add column activo boolean default true;
create table public.servicio_equipo(servicio_id uuid references public.servicios(id),equipo_id uuid references public.equipo(id),primary key(servicio_id,equipo_id));
create table public.pagos_pendientes(
 id uuid primary key default gen_random_uuid(), slug text not null, nombre text, apellido text, telefono text, email text,
 monto numeric, metodo_pago text, consumidor_id uuid, reserva_items jsonb, estado text default 'pendiente', payment_id text
);
create table public.reprogramaciones(id uuid primary key default gen_random_uuid(),slug text not null,turno_id uuid references public.turnos(id),fecha_actual date,hora_actual text,fecha_propuesta date,hora_propuesta text,estado text default 'pendiente',resuelto_at timestamptz);
create unique index turnos_grupo_reserva_orden_key on public.turnos(grupo_reserva_id,grupo_reserva_orden) where grupo_reserva_id is not null;
grant all on public.servicio_equipo,public.pagos_pendientes,public.reprogramaciones to service_role;
-- Minimal rows/columns for original legacy Browse/consulta RPC declarations.
alter table public.usuarios add column activo boolean default true, add column modo_agenda text default 'normal', add column estado_suscripcion text default 'activo', add column fecha_vencimiento timestamptz;
alter table public.equipo add column apellido text;
alter table public.servicios add column nombre text,add column owner_equipo_id uuid,add column precio numeric default 1000;
alter table public.servicio_equipo add column precio_override numeric;
alter table public.turnos add column browse_referencia uuid,add column browse_cierre timestamptz,add column tc_gastados integer;
create table public.consumidores(id uuid primary key default gen_random_uuid(), nombre_persona text, apellido text, telefono text, email text, activo boolean default true,email_verificado boolean default true);
create table public.turnits_recompensas(id uuid primary key default gen_random_uuid(),slug text,servicio_id uuid,activo boolean,stock integer,tipo text,objeto_id uuid,nombre text,copago numeric,monedas integer,updated_at timestamptz);
create table public.turnits_offers(id uuid primary key default gen_random_uuid(),slug text,servicio_id uuid,equipo_id uuid,activo boolean,precio_minimo numeric);
create table public.extras(id uuid primary key default gen_random_uuid(),slug text,activo boolean,owner_equipo_id uuid,nombre text);
create table public.tc_billeteras(consumidor_id uuid primary key,saldo integer default 0);
create table public.tc_movimientos(consumidor_id uuid,turno_id uuid,monedas integer,motivo text);
create table public.consultas(id uuid primary key default gen_random_uuid(),consumidor_id uuid,slug text,servicio_id uuid,estado text default 'abierta');
create table public.consulta_presupuestos(id uuid primary key default gen_random_uuid(),consulta_id uuid,estado text default 'aceptado',turno_id uuid,vence_at timestamptz,fecha date,hora time,duracion integer,total numeric,equipo_id uuid);
grant all on public.consumidores,public.turnits_recompensas,public.turnits_offers,public.extras,public.tc_billeteras,public.tc_movimientos,public.consultas,public.consulta_presupuestos to service_role;
create table public.membresias(id uuid primary key default gen_random_uuid());
alter table public.pagos_pendientes add column fecha date,add column hora text,add column servicio_id uuid,
 add column servicio_nombre text,add column equipo_id uuid,add column equipo_nombre text,add column precio_servicio numeric,add column browse_turno_id uuid;
