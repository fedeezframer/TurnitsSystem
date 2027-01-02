-- Isolated QA migration. No user data. All instances, legacy/native models share the same account/day.
create table if not exists public.otturn_free_daily (
 account_hash text not null check (account_hash ~ '^[0-9a-f]{64}$'),
 day date not null,
 neurons bigint not null default 0 check (neurons >= 0),
 primary key(account_hash,day)
);
create table if not exists public.otturn_free_reservations (
 request_id uuid primary key,
 account_hash text not null,
 day date not null,
 reserved integer not null check (reserved between 1 and 8000),
 actual integer check (actual between 1 and 1000000),
 foreign key(account_hash,day) references public.otturn_free_daily(account_hash,day)
);
alter table public.otturn_free_daily enable row level security;
alter table public.otturn_free_reservations enable row level security;
revoke all on public.otturn_free_daily, public.otturn_free_reservations from public, anon, authenticated;
grant select,insert,update on public.otturn_free_daily, public.otturn_free_reservations to service_role;

create or replace function public.otturn_free_reserve(p_account text,p_request uuid,p_neurons integer,p_limit integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
 d date := (statement_timestamp() at time zone 'UTC')::date;
 n bigint;
begin
 if p_account is null or p_account !~ '^[0-9a-f]{64}$' or p_request is null or p_neurons is null or p_limit is null or
    p_neurons < 1 or p_limit not between 1 and 8000 or p_neurons > p_limit then
   return false;
 end if;
 -- Serialize account/day reservations at the row level; no read-modify-write race.
 insert into public.otturn_free_daily(account_hash,day,neurons) values(p_account,d,0) on conflict do nothing;
 select neurons into n from public.otturn_free_daily where account_hash=p_account and day=d for update;
 if n + p_neurons > p_limit then return false; end if;
 insert into public.otturn_free_reservations(request_id,account_hash,day,reserved)
 values(p_request,p_account,d,p_neurons) on conflict do nothing;
 if not found then return false; end if;
 update public.otturn_free_daily set neurons=neurons+p_neurons where account_hash=p_account and day=d;
 return true;
end $$;

create or replace function public.otturn_free_settle(p_account text,p_request uuid,p_neurons integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
 r public.otturn_free_reservations%rowtype;
begin
 if p_neurons is null or p_neurons not between 1 and 1000000 then return false; end if;
 -- Lock the same daily row before request row; preserve cross-instance ordering.
 select * into r from public.otturn_free_reservations where request_id=p_request and account_hash=p_account;
 if not found then return false; end if;
 perform 1 from public.otturn_free_daily where account_hash=r.account_hash and day=r.day for update;
 select * into r from public.otturn_free_reservations where request_id=p_request and account_hash=p_account for update;
 if not found or r.actual is not null then return false; end if;
 update public.otturn_free_daily set neurons=neurons-r.reserved+p_neurons
   where account_hash=r.account_hash and day=r.day;
 -- Actual may exceed reserve: debit the larger number and block subsequent calls.
 update public.otturn_free_reservations set actual=p_neurons where request_id=p_request and account_hash=p_account;
 return true;
end $$;
revoke all on function public.otturn_free_reserve(text,uuid,integer,integer) from public,anon,authenticated;
revoke all on function public.otturn_free_settle(text,uuid,integer) from public,anon,authenticated;
grant execute on function public.otturn_free_reserve(text,uuid,integer,integer) to service_role;
grant execute on function public.otturn_free_settle(text,uuid,integer) to service_role;
