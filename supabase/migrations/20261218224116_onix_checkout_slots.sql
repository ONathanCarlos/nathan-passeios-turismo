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
  sweep_attempt_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Keep the receipt address out of general order selects, vouchers and pushes.
create table public.onix_checkout_receipt_recipients (
  order_id uuid primary key references public.onix_checkout_orders(id) on delete cascade,
  email text not null check (
    length(email) between 3 and 200 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  )
);
alter table public.onix_checkout_receipt_recipients enable row level security;
revoke all on public.onix_checkout_receipt_recipients from public, anon, authenticated;
grant select, insert on public.onix_checkout_receipt_recipients to service_role;

create table public.onix_checkout_seat_holds (
  order_id uuid not null references public.onix_checkout_orders(id) on delete restrict,
  slot_id uuid not null references public.onix_checkout_slots(id) on delete restrict,
  stock_epoch bigint not null,
  primary key(order_id, slot_id)
);
create index on public.onix_checkout_seat_holds(slot_id);
create index on public.onix_checkout_orders((coalesce(sweep_attempt_at, created_at)), id)
where state = 'pending' and gateway_order_id is not null;

-- Mark attempts even if the provider is unavailable; slow orders must not
-- crowd out the rest of the queue. The short lease also prevents overlapping
-- job runs picking the same order. Final result recording remains idempotent.
create function public.onix_checkout_claim_sweep(p_limit integer)
returns setof public.onix_checkout_orders
language sql set search_path = '' as $$
  with candidates as (
    select id from public.onix_checkout_orders
    where state = 'pending' and gateway_order_id is not null
      and (sweep_attempt_at is null or sweep_attempt_at < statement_timestamp() - interval '50 seconds')
    order by coalesce(sweep_attempt_at, created_at), id
    for update skip locked
    limit least(20, greatest(1, coalesce(p_limit, 10)))
  )
  update public.onix_checkout_orders o set sweep_attempt_at = statement_timestamp()
  from candidates c where c.id = o.id
  returning o.*;
$$;
revoke execute on function public.onix_checkout_claim_sweep(integer) from public, anon, authenticated;
grant execute on function public.onix_checkout_claim_sweep(integer) to service_role;

-- A WhatsApp/ADM confirmation and a checkout draw from the same departure.
create table public.onix_checkout_manual_seats (
  reservation_id uuid not null references public.reservas(id) on delete restrict,
  tour_key text not null,
  travel_date date not null,
  slot_id uuid not null references public.onix_checkout_slots(id) on delete restrict,
  people integer not null check (people between 1 and 500),
  stock_epoch bigint not null,
  primary key(reservation_id,tour_key,travel_date)
);
alter table public.onix_checkout_manual_seats enable row level security;
revoke all on public.onix_checkout_manual_seats from public,anon,authenticated;
grant select,insert,delete on public.onix_checkout_manual_seats to service_role;

create table public.onix_checkout_events (
  order_id uuid not null references public.onix_checkout_orders(id) on delete restrict,
  event text not null check (event in ('admin_paid','customer_paid','admin_payment_review')),
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  dispatch_attempts integer not null default 0 check (dispatch_attempts between 0 and 10),
  dispatch_lease uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz not null default now(),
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
  p_total_cents integer, p_people integer, p_method text, p_slots uuid[], p_receipt_email text default null)
returns public.onix_checkout_orders
language plpgsql security invoker set search_path = '' as $$
declare o public.onix_checkout_orders; slot public.onix_checkout_slots; n integer := 0;
begin
  if p_slots is null or cardinality(p_slots) > 12 or
     (select count(distinct x) from unnest(p_slots) as x) <> cardinality(p_slots) then
    raise exception 'invalid_slots';
  end if;
  -- All assignment paths lock the reservation first, then departure(s).
  perform 1 from public.reservas where id=p_reservation_id for update;
  if not found then raise exception 'reservation_not_found'; end if;
  if exists(select 1 from public.onix_checkout_manual_seats where reservation_id=p_reservation_id) or
     exists(select 1 from public.reservation_seat_confirmations where reservation_id=p_reservation_id) then
    raise exception 'reservation_already_confirmed_manually';
  end if;
  insert into public.onix_checkout_orders(id,reservation_id,proof_hash,total_cents,people,method,hold_until)
  values(p_id,p_reservation_id,p_proof_hash,p_total_cents,p_people,p_method,now()+interval '35 minutes')
  on conflict(id) do nothing returning * into o;
  if not found then
    select * into o from public.onix_checkout_orders where id = p_id;
    if o.proof_hash is distinct from p_proof_hash or o.reservation_id is distinct from p_reservation_id or
       o.total_cents is distinct from p_total_cents or o.people is distinct from p_people or o.method is distinct from p_method or
       (select email from public.onix_checkout_receipt_recipients where order_id = p_id) is distinct from p_receipt_email or
       exists (select slot_id from public.onix_checkout_seat_holds where order_id = p_id except select unnest(p_slots)) or
       exists (select unnest(p_slots) except select slot_id from public.onix_checkout_seat_holds where order_id = p_id) then
      raise exception 'checkout_request_conflict';
    end if;
    return o;
  end if;
  if p_receipt_email is not null then
    insert into public.onix_checkout_receipt_recipients(order_id,email) values(o.id,p_receipt_email);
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
 public.onix_checkout_hold(uuid,uuid,text,integer,integer,text,uuid[],text),
 public.onix_checkout_record_result(uuid,text,text) from public,anon,authenticated;
grant execute on function public.onix_checkout_set_slot(text,timestamptz,integer,bigint),
 public.onix_checkout_hold(uuid,uuid,text,integer,integer,text,uuid[],text),
 public.onix_checkout_record_result(uuid,text,text) to service_role;


-- Use this from the authenticated ADM instead of decrementing only the daily
-- counter. Preserve the older accounting entry for the five counted tours.
create function public.onix_checkout_manual_confirmation(p_reserva uuid, p_key text, p_date date, p_slot uuid,
  p_adults integer, p_children integer, p_add boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare
  previous public.onix_checkout_manual_seats;
  slot public.onix_checkout_slots;
  party integer;
  countable boolean := p_key in ('escuna','catamara','jardineira','arraial','cabofrio');
begin
  perform 1 from public.reservas where id=p_reserva for update;
  if not found then raise exception 'reservation_not_found'; end if;
  if exists(select 1 from public.onix_checkout_orders where reservation_id=p_reserva and state<>'closed') then
    raise exception 'checkout_in_progress';
  end if;
  if p_add is null or p_key is null or p_date is null or p_key ~ '(^|[_-])lancha($|[_-])' or
    not exists(select 1 from public.reserva_passeios item join public.reserva_voucher_emissoes issuance
        on item.emissao_id=issuance.id where issuance.reserva_id=p_reserva and issuance.status='issued'
        and item.tour_key=p_key and item.data_viagem=p_date) then
    raise exception 'voucher_component_unverified';
  end if;
  select * into previous from public.onix_checkout_manual_seats
  where reservation_id=p_reserva and tour_key=p_key and travel_date=p_date;

  if p_add then
    if p_adults is null or p_adults not between 0 and 500 or p_children is null or
       p_children not between 0 and 500 then raise exception 'invalid_party'; end if;
    party := p_adults + p_children;
    if party not between 1 and 500 then raise exception 'invalid_party'; end if;
    if previous.reservation_id is not null then
      if previous.slot_id=p_slot and previous.people=party then return; end if;
      raise exception 'manual_confirmation_exists';
    end if;
    select * into slot from public.onix_checkout_slots where id=p_slot for update;
    if not found or slot.tour_key<>p_key or (slot.starts_at at time zone 'America/Sao_Paulo')::date<>p_date or
       slot.starts_at<=now() then raise exception 'slot_unavailable'; end if;
    if slot.remaining<party then raise exception 'insufficient_seats'; end if;
    update public.onix_checkout_slots set remaining=remaining-party,revision=revision+1,updated_at=clock_timestamp() where id=slot.id;
    insert into public.onix_checkout_manual_seats(reservation_id,tour_key,travel_date,slot_id,people,stock_epoch)
    values(p_reserva,p_key,p_date,p_slot,party,slot.stock_epoch);
    if countable then perform public.confirm_reservation_seats(p_reserva,p_key,p_date,p_adults,p_children,true); end if;
  else
    if previous.reservation_id is null then return; end if;
    -- Do not undo another booking/schedule after a stale review, and only
    -- restore seats to the same stock snapshot that supplied them.
    if previous.slot_id is distinct from p_slot then raise exception 'slot_changed_refresh'; end if;
    update public.onix_checkout_slots set remaining=remaining+previous.people,revision=revision+1,updated_at=clock_timestamp()
    where id=previous.slot_id and stock_epoch=previous.stock_epoch;
    delete from public.onix_checkout_manual_seats
      where reservation_id=p_reserva and tour_key=p_key and travel_date=p_date;
    if countable then perform public.confirm_reservation_seats(p_reserva,p_key,p_date,0,0,false); end if;
  end if;
end $$;
revoke execute on function public.onix_checkout_manual_confirmation(uuid,text,date,uuid,integer,integer,boolean)
from public,anon,authenticated;
grant execute on function public.onix_checkout_manual_confirmation(uuid,text,date,uuid,integer,integer,boolean)
to service_role;

-- Durable delivery: simultaneous workers claim disjoint events. Repeated
-- provider webhooks cannot insert a second notice with the same event key.
create index on public.onix_checkout_events(next_attempt_at,created_at)
  where dispatched_at is null;

create function public.onix_checkout_claim_notices(p_lease uuid,p_limit integer default 10,p_events text[] default null)
returns table(order_id uuid,event text,dispatch_attempts integer)
language sql security invoker set search_path='' as $$
  with candidates as (
    select e.order_id,e.event
    from public.onix_checkout_events e
    join public.onix_checkout_orders o on o.id=e.order_id
    where p_lease is not null and e.dispatched_at is null and e.dispatch_attempts<10
      and (e.lease_until is null or e.lease_until<=now())
      and e.next_attempt_at<=now() and (p_events is null or e.event=any(p_events))
      and case when e.event='admin_payment_review' then o.state='payment_review' else o.state='paid' end
    order by e.next_attempt_at,e.created_at,e.order_id,e.event
    limit greatest(0,least(coalesce(p_limit,0),25))
    for update of e skip locked
  )
  update public.onix_checkout_events e
  set dispatch_lease=p_lease,lease_until=now()+interval '2 minutes',dispatch_attempts=e.dispatch_attempts+1
  from candidates c where e.order_id=c.order_id and e.event=c.event
  returning e.order_id,e.event,e.dispatch_attempts;
$$;

create function public.onix_checkout_finish_notice(p_order uuid,p_event text,p_lease uuid,p_delivered boolean)
returns boolean language sql security invoker set search_path='' as $$
  with touched as (
    update public.onix_checkout_events e
    set dispatched_at=case when p_delivered then clock_timestamp() else null end,
      next_attempt_at=now() + (least(900, 15 * (2 ^ e.dispatch_attempts)::int) * interval '1 second'),
      dispatch_lease=null,lease_until=null
    where e.order_id=p_order and e.event=p_event and e.dispatch_lease=p_lease
      and e.lease_until>now() and e.dispatched_at is null and p_delivered is not null
    returning 1
  )
  select exists(select 1 from touched);
$$;
revoke execute on function public.onix_checkout_claim_notices(uuid,integer,text[]),
  public.onix_checkout_finish_notice(uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.onix_checkout_claim_notices(uuid,integer,text[]),
  public.onix_checkout_finish_notice(uuid,text,uuid,boolean) to service_role;
