-- Deploy only after the checkout adapter and reconciliation worker pass staging.
-- All mutations are internal service-role operations. No anonymous RPC or table access.
create table public.onix_checkout_slots (
  id uuid primary key default gen_random_uuid(),
  tour_key text not null check (tour_key ~ '^[a-z0-9_-]{1,80}$' and tour_key !~ '(^|[_-])lancha($|[_-])'),
  starts_at timestamptz not null,
  remaining integer not null check (remaining between 0 and 1000),
  revision bigint not null default 1 check (revision > 0),
  stock_epoch bigint not null default 1 check (stock_epoch > 0),
  updated_at timestamptz not null default now(),
  unique(tour_key, starts_at)
);

create table public.onix_checkout_orders (
  id uuid primary key,
  reservation_id uuid not null unique references public.reservas(id) on delete restrict,
  proof_hash text not null check (proof_hash ~ '^[a-f0-9]{64}$'),
  external_reference text generated always as ('onix-' || id::text) stored unique,
  gateway_order_id text unique,
  payment_ui jsonb,
  total_cents integer not null check (total_cents between 1 and 1000000000),
  people integer not null check (people between 1 and 100),
  method text not null check (method in ('pix','credit')),
  state text not null default 'pending' check (state in ('pending','paid','payment_review','closed')),
  hold_until timestamptz not null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.onix_checkout_seat_holds (
  order_id uuid not null references public.onix_checkout_orders(id) on delete restrict,
  slot_id uuid not null references public.onix_checkout_slots(id) on delete restrict,
  stock_epoch bigint not null,
  primary key(order_id, slot_id)
);
create index on public.onix_checkout_seat_holds(slot_id);
create index on public.onix_checkout_orders(updated_at, id) where state = 'pending';

create table public.onix_checkout_events (
  order_id uuid not null references public.onix_checkout_orders(id) on delete restrict,
  event text not null check (event in ('admin_paid','customer_paid','admin_payment_review')),
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  primary key(order_id, event)
);

alter table public.onix_checkout_slots enable row level security;
alter table public.onix_checkout_orders enable row level security;
alter table public.onix_checkout_seat_holds enable row level security;
alter table public.onix_checkout_events enable row level security;

revoke all on public.onix_checkout_slots, public.onix_checkout_orders, public.onix_checkout_seat_holds, public.onix_checkout_events from public, anon, authenticated;
grant select, insert, update on public.onix_checkout_slots, public.onix_checkout_orders, public.onix_checkout_seat_holds, public.onix_checkout_events to service_role;

-- Input: net places still available for sale after accounting for past sales
-- and current holds. Require latest revision, including check against holds or
-- releases that happened while the ADM had the edit modal open.
create function public.onix_checkout_set_slot(p_tour_key text, p_starts_at timestamptz, p_remaining integer, p_expected_revision bigint)
returns public.onix_checkout_slots
language plpgsql security invoker set search_path = '' as $$
declare slot public.onix_checkout_slots;
begin
  if p_starts_at <= now() then raise exception 'departure_in_past'; end if;
  if p_expected_revision is null then
    insert into public.onix_checkout_slots(tour_key,starts_at,remaining) values(p_tour_key,p_starts_at,p_remaining)
    on conflict(tour_key,starts_at) do nothing returning * into slot;
  else
    update public.onix_checkout_slots set remaining = p_remaining, revision = revision + 1, stock_epoch = stock_epoch + 1, updated_at = clock_timestamp()
    where tour_key = p_tour_key and starts_at = p_starts_at and revision = p_expected_revision returning * into slot;
  end if;
  if not found then raise exception 'slot_changed_refresh'; end if;
  return slot;
end $$;

-- Quote, checkout/audience ownership and required slots are resolved/verified
-- by the calling Edge Function. The slot array must cover every capped component.
-- An empty array is reserved for independently verified uncapped dining.
create function public.onix_checkout_hold(p_id uuid, p_reservation_id uuid, p_proof_hash text,
  p_total_cents integer, p_people integer, p_method text, p_slots uuid[])
returns public.onix_checkout_orders
language plpgsql security invoker set search_path = '' as $$
declare o public.onix_checkout_orders; slot public.onix_checkout_slots; n integer := 0;
begin
  if p_slots is null or cardinality(p_slots) > 12 or
     (select count(distinct x) from unnest(p_slots) as x) <> cardinality(p_slots) then
    raise exception 'invalid_slots';
  end if;
  insert into public.onix_checkout_orders(id,reservation_id,proof_hash,total_cents,people,method,hold_until)
  values(p_id,p_reservation_id,p_proof_hash,p_total_cents,p_people,p_method,now()+interval '35 minutes')
  on conflict(id) do nothing returning * into o;
  if not found then
    select * into o from public.onix_checkout_orders where id = p_id;
    if o.proof_hash is distinct from p_proof_hash or o.reservation_id is distinct from p_reservation_id or
       o.total_cents is distinct from p_total_cents or o.people is distinct from p_people or o.method is distinct from p_method or
       exists (select slot_id from public.onix_checkout_seat_holds where order_id = p_id except select unnest(p_slots)) or
       exists (select unnest(p_slots) except select slot_id from public.onix_checkout_seat_holds where order_id = p_id) then
      raise exception 'checkout_request_conflict';
    end if;
    return o;
  end if;
  for slot in select * from public.onix_checkout_slots where id = any(p_slots) order by id for update loop
    if slot.starts_at <= o.hold_until then raise exception 'departure_too_soon'; end if;
    if slot.remaining < o.people then raise exception 'insufficient_seats'; end if;
    update public.onix_checkout_slots set remaining = remaining - o.people, revision = revision + 1, updated_at = clock_timestamp()
    where id = slot.id;
    insert into public.onix_checkout_seat_holds(order_id,slot_id,stock_epoch) values(o.id,slot.id,slot.stock_epoch);
    n := n+1;
  end loop;
  if n <> cardinality(p_slots) then raise exception 'slot_unavailable'; end if;
  return o;
end $$;

-- Only the trusted Mercado Pago reconciler calls this operation after validating
-- the signed webhook (or a worker sweep) AND independently reading the Order.
-- Late confirmation is "payment_review" rather than a second issue of seats.
create function public.onix_checkout_record_result(p_id uuid, p_provider_order text, p_result text)
returns public.onix_checkout_orders
language plpgsql security invoker set search_path = '' as $$
declare o public.onix_checkout_orders; next_state text; slot_uuid uuid;
begin
  if p_result is null or p_result not in ('pending','paid','payment_review','closed') or
     p_provider_order is null or p_provider_order !~ '^ORD(TST)?[A-Z0-9]{26}$' then raise exception 'invalid_order_result'; end if;
  select * into o from public.onix_checkout_orders where id = p_id for update;
  if not found or (o.gateway_order_id is not null and o.gateway_order_id <> p_provider_order) then
    raise exception 'checkout_order_mismatch';
  end if;
  next_state := case
    when o.state = 'payment_review' then o.state
    when o.state = 'paid' then case when p_result in ('closed','payment_review') then 'payment_review' else 'paid' end
    when o.state = 'closed' then case when p_result in ('paid','payment_review') then 'payment_review' else 'closed' end
    when p_result = 'paid' and now() >= o.hold_until then 'payment_review'
    else p_result end;
  if next_state = 'closed' and o.state = 'pending' then
    -- Same slot order as holds, preventing cyclic locking across packages.
    for slot_uuid in select slot_id from public.onix_checkout_seat_holds where order_id = o.id order by slot_id loop
      update public.onix_checkout_slots s set remaining = remaining + o.people, revision = revision + 1, updated_at = clock_timestamp()
      from public.onix_checkout_seat_holds h
      where h.order_id = o.id and s.id = slot_uuid and s.id = h.slot_id and s.stock_epoch = h.stock_epoch;
    end loop;
  end if;
  if next_state = 'paid' and o.state <> 'paid' then
    insert into public.onix_checkout_events(order_id,event)
    values(o.id,'admin_paid'),(o.id,'customer_paid') on conflict do nothing;
  elsif next_state = 'payment_review' and o.state <> 'payment_review' then
    insert into public.onix_checkout_events(order_id,event)
    values(o.id,'admin_payment_review') on conflict do nothing;
  end if;
  update public.onix_checkout_orders set state = next_state, gateway_order_id = p_provider_order,
    payment_ui = case when next_state = 'pending' then payment_ui else null end, updated_at = clock_timestamp()
  where id = p_id returning * into o;
  return o;
end $$;

revoke execute on function public.onix_checkout_set_slot(text,timestamptz,integer,bigint),
 public.onix_checkout_hold(uuid,uuid,text,integer,integer,text,uuid[]),
 public.onix_checkout_record_result(uuid,text,text) from public,anon,authenticated;
grant execute on function public.onix_checkout_set_slot(text,timestamptz,integer,bigint),
 public.onix_checkout_hold(uuid,uuid,text,integer,integer,text,uuid[]),
 public.onix_checkout_record_result(uuid,text,text) to service_role;
