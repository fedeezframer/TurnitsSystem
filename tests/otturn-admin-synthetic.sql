-- Synthetic test only, no live DB.
create role anon;create role authenticated;create role service_role bypassrls;
create table public.usuarios(id uuid primary key default gen_random_uuid(),slug text unique,activo boolean default true,plan text default 'premium',estado_suscripcion text default 'activo',fecha_vencimiento date,horarios jsonb default '{}',excepciones jsonb default '[]');
create table public.equipo(id uuid primary key default gen_random_uuid(),slug text,nombre text,apellido text,activo boolean default true,"es_dueño" boolean default false,color text,rol text,foto_url text,login_email text,login_activado boolean default false,puede_configurar_horarios boolean default false,puede_recibir_pagos_personales boolean default false,puede_crear_servicios boolean default false,puede_registrar_turnos_manuales boolean default false,comision_por_servicio numeric,sucursal_id uuid);
create table public.servicios(id uuid primary key default gen_random_uuid(),slug text,nombre text,activo boolean default true,owner_equipo_id uuid);
create table public.turnos(id uuid primary key default gen_random_uuid(),slug text,nombre text,apellido text,email text,telefono text,consumidor_id uuid,fecha date,hora time,estado text);
create table public.lista_espera(id uuid primary key default gen_random_uuid(),slug text,fecha date,servicio_id uuid,nombre text,telefono text,email text,canal_aviso text,estado text);
grant usage on schema public to service_role;grant all on all tables in schema public to service_role;
