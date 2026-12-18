-- TEST environment only. Never deploy this branch/migration to the live Ônix project.
do $$ begin
  if current_setting('app.settings.api_url',true) like '%tznharvftwgjpkqmxleb%' then
    raise exception 'checkout test migration cannot run on live Onix';
  end if;
end $$;
create table public.onix_test_checkout_days (
  day date primary key,
  seats integer not null check (seats between 0 and 50),
  base_cents integer not null check (base_cents between 100 and 100000),
  central_pier boolean not null default false
);

create table public.onix_test_checkouts (
  id uuid primary key,
  proof_hash text not null check(proof_hash ~ '^[0-9a-f]{64}$'),
  day date not null references public.onix_test_checkout_days(day),
  customer_name text not null check(length(customer_name) between 2 and 100),
  email text not null check(length(email) between 5 and 200),
  phone text not null check(phone ~ '^[0-9]{8,15}$'),
  adults int not null check(adults between 1 and 50),
  child_ages int[] not null default '{}',
  seats int not null check(seats between 1 and 50),
  method text not null check(method in ('pix','credit')),
  amount_cents int not null check(amount_cents > 0),
  state text not null default 'review' check(state in ('review','releasing','pending','paid','closed','payment_review')),
  gateway_order text unique,
  payment_ui jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  released_at timestamptz,
  expires_at timestamptz,
  terms_version text not null
);
create index on public.onix_test_checkouts(day,state);
create table public.onix_test_paid_delivery (
  id uuid primary key default gen_random_uuid(),
  checkout_id uuid not null references public.onix_test_checkouts(id) on delete cascade,
  channel text not null check(channel in ('admin_push','customer_email')),
  outcome text not null default 'queued',
  created_at timestamptz not null default now(),
  unique(checkout_id,channel)
);
alter table public.onix_test_checkout_days enable row level security;
alter table public.onix_test_checkouts enable row level security;
alter table public.onix_test_paid_delivery enable row level security;
revoke all on public.onix_test_checkout_days,public.onix_test_checkouts,public.onix_test_paid_delivery from public,anon,authenticated;
grant all on public.onix_test_checkout_days,public.onix_test_checkouts,public.onix_test_paid_delivery to service_role;

create function public.onix_test_slots(p_day date) returns integer
language sql stable security invoker set search_path='' as $$
 select greatest(0, d.seats - coalesce((
   select sum(c.seats) from public.onix_test_checkouts c
   where c.day=d.day and c.state in ('releasing','pending','paid','payment_review')
 ),0))::integer from public.onix_test_checkout_days d where d.day=p_day
$$;

create function public.onix_test_set_day(p_day date,p_seats int,p_base int,p_central boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare taken int;
begin
 insert into public.onix_test_checkout_days(day,seats,base_cents,central_pier)
 values(p_day,p_seats,p_base,p_central) on conflict(day) do nothing;
 perform 1 from public.onix_test_checkout_days where day=p_day for update;
 select coalesce(sum(seats),0) into taken from public.onix_test_checkouts where day=p_day and state in ('releasing','pending','paid','payment_review');
 if p_seats < taken then raise exception 'below_reserved_capacity' using errcode='22023'; end if;
 update public.onix_test_checkout_days set seats=p_seats,base_cents=p_base,central_pier=p_central where day=p_day;
end $$;

create function public.onix_test_release(p_id uuid) returns public.onix_test_checkouts
language plpgsql security invoker set search_path='' as $$
declare r public.onix_test_checkouts; stock public.onix_test_checkout_days; fare int;
begin
 select * into r from public.onix_test_checkouts where id=p_id;
 if not found then raise exception 'checkout_not_found' using errcode='22023'; end if;
 select * into stock from public.onix_test_checkout_days where day=r.day for update;
 select * into r from public.onix_test_checkouts where id=p_id for update;
 if r.state='releasing' then return r; end if;
 if r.state<>'review' then raise exception 'already_released' using errcode='22023'; end if;
 if r.day < (now() at time zone 'America/Sao_Paulo')::date then raise exception 'past_tour' using errcode='22023'; end if;
 if coalesce(public.onix_test_slots(r.day),0) < r.seats then raise exception 'no_seats' using errcode='22023'; end if;
 fare := (stock.base_cents * r.adults) + (round(stock.base_cents::numeric/2)::int * (
   select count(*) from unnest(r.child_ages) a where a>=6
 ));
 fare := (case when r.method='credit' then round(fare::numeric*1.10)::int else fare end)
   + (case when stock.central_pier then 500*(r.adults+(select count(*) from unnest(r.child_ages) a where a>=5)) else 0 end);
 if fare<>r.amount_cents then raise exception 'quote_changed_rebook' using errcode='22023'; end if;
 update public.onix_test_checkouts set state='releasing',released_at=now(),expires_at=now()+interval '30 minutes'
 where id=p_id returning * into r;
 return r;
end $$;

create function public.onix_test_payment_result(p_id uuid,p_order text,p_result text,p_ui jsonb default null)
returns public.onix_test_checkouts
language plpgsql security invoker set search_path='' as $$
declare r public.onix_test_checkouts; next_state text;
begin
 select * into r from public.onix_test_checkouts where id=p_id for update;
 if not found or r.state='review' or (r.gateway_order is not null and r.gateway_order<>p_order) then
   raise exception 'order_mismatch' using errcode='22023';
 end if;
 if p_result not in ('paid','pending','closed','review') then raise exception 'unknown_transition' using errcode='22023'; end if;
 if r.state='paid' then
   if p_result in ('closed','review') then
     update public.onix_test_checkouts set state='payment_review',payment_ui=null where id=p_id returning * into r;
   end if;
   return r;
 end if;
 if r.state='payment_review' then return r; end if;
 if r.state='closed' then
   if p_result='paid' then
     update public.onix_test_checkouts set state='payment_review',payment_ui=null where id=p_id returning * into r;
   end if;
   return r;
 end if;
 next_state := case
   when p_result='review' then 'payment_review'
   when p_result='paid' and (r.expires_at is null or now()>r.expires_at) then 'payment_review'
   else p_result end;
 update public.onix_test_checkouts set state=next_state,gateway_order=p_order,
   payment_ui=case when next_state='pending' then coalesce(p_ui,payment_ui) else null end,
   paid_at=case when next_state='paid' then now() else null end
 where id=p_id returning * into r;
 if r.state='paid' then
   insert into public.onix_test_paid_delivery(checkout_id,channel)
   values(p_id,'admin_push'),(p_id,'customer_email') on conflict(checkout_id,channel) do nothing;
 end if;
 return r;
end $$;

revoke execute on function public.onix_test_slots(date),public.onix_test_set_day(date,int,int,boolean),
  public.onix_test_release(uuid),public.onix_test_payment_result(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.onix_test_slots(date),public.onix_test_set_day(date,int,int,boolean),
  public.onix_test_release(uuid),public.onix_test_payment_result(uuid,text,text,jsonb) to service_role;
