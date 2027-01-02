-- QA only. Same shared 8k account/day ceiling, plus 1600 per verified business/day.
-- No subscription changes, no customer records, no plan upgrades.
create table if not exists public.otturn_free_business_daily (
 account_hash text not null,
 day date not null,
 business_hash text not null check (business_hash ~ '^[0-9a-f]{64}$'),
 neurons bigint not null default 0 check (neurons>=0),
 primary key(account_hash,day,business_hash),
 foreign key(account_hash,day) references public.otturn_free_daily(account_hash,day)
);
alter table public.otturn_free_business_daily enable row level security;
revoke all on public.otturn_free_business_daily from public,anon,authenticated;
grant select,insert,update on public.otturn_free_business_daily to service_role;
alter table public.otturn_free_reservations add column if not exists business_hash text;

create or replace function public.otturn_free_reserve_v2(p_account text,p_business text,p_request uuid,p_neurons integer,p_limit integer,p_business_limit integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
 d date := (statement_timestamp() at time zone 'UTC')::date;
 n bigint; b bigint;
begin
 if p_account is null or p_account !~ '^[0-9a-f]{64}$' or p_business is null or p_business !~ '^[0-9a-f]{64}$' or
    p_request is null or p_neurons is null or p_limit is null or p_business_limit is null or
    p_limit not between 1 and 8000 or p_business_limit not between 1 and 1600 or p_neurons < 1 or
    p_neurons > least(p_limit,p_business_limit) then return false; end if;
 insert into public.otturn_free_daily(account_hash,day,neurons) values(p_account,d,0) on conflict do nothing;
 select neurons into n from public.otturn_free_daily where account_hash=p_account and day=d for update;
 if n+p_neurons>p_limit then return false; end if;
 insert into public.otturn_free_business_daily(account_hash,day,business_hash,neurons) values(p_account,d,p_business,0) on conflict do nothing;
 select neurons into b from public.otturn_free_business_daily where account_hash=p_account and day=d and business_hash=p_business for update;
 if b+p_neurons>p_business_limit then return false; end if;
 insert into public.otturn_free_reservations(request_id,account_hash,day,reserved,business_hash)
 values(p_request,p_account,d,p_neurons,p_business) on conflict do nothing;
 if not found then return false; end if;
 update public.otturn_free_daily set neurons=neurons+p_neurons where account_hash=p_account and day=d;
 update public.otturn_free_business_daily set neurons=neurons+p_neurons where account_hash=p_account and day=d and business_hash=p_business;
 return true;
end $$;

create or replace function public.otturn_free_settle_v2(p_account text,p_business text,p_request uuid,p_neurons integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.otturn_free_reservations%rowtype;
begin
 if p_neurons is null or p_neurons not between 1 and 1000000 then return false; end if;
 select * into r from public.otturn_free_reservations where request_id=p_request and account_hash=p_account and business_hash=p_business;
 if not found then return false; end if;
 -- Always acquire locks in the same account -> business -> receipt order.
 perform 1 from public.otturn_free_daily where account_hash=r.account_hash and day=r.day for update;
 perform 1 from public.otturn_free_business_daily where account_hash=r.account_hash and day=r.day and business_hash=r.business_hash for update;
 if not found then return false; end if;
 select * into r from public.otturn_free_reservations where request_id=p_request and account_hash=p_account and business_hash=p_business for update;
 if not found or r.actual is not null then return false; end if;
 update public.otturn_free_daily set neurons=neurons-r.reserved+p_neurons where account_hash=r.account_hash and day=r.day;
 update public.otturn_free_business_daily set neurons=neurons-r.reserved+p_neurons
    where account_hash=r.account_hash and day=r.day and business_hash=r.business_hash;
 update public.otturn_free_reservations set actual=p_neurons where request_id=p_request and account_hash=p_account and business_hash=p_business;
 return true;
end $$;
revoke all on function public.otturn_free_reserve_v2(text,text,uuid,integer,integer,integer) from public,anon,authenticated;
revoke all on function public.otturn_free_settle_v2(text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.otturn_free_reserve_v2(text,text,uuid,integer,integer,integer) to service_role;
grant execute on function public.otturn_free_settle_v2(text,text,uuid,integer) to service_role;
-- A previous QA API cannot bypass the per-business ledger; any uncertain
-- older reserve remains debited until the next UTC day.
revoke execute on function public.otturn_free_reserve(text,uuid,integer,integer) from service_role;
revoke execute on function public.otturn_free_settle(text,uuid,integer) from service_role;
