-- Empty agenda only; no checkout tables, triggers, orders, or reservation updates.
-- Independent of payment activation. Review in isolated staging before deploying.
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

alter table public.onix_checkout_slots enable row level security;
revoke all on public.onix_checkout_slots from public,anon,authenticated,service_role;
grant select,insert,update on public.onix_checkout_slots to service_role;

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

revoke execute on function public.onix_checkout_set_slot(text,timestamptz,integer,bigint) from public,anon,authenticated;
grant execute on function public.onix_checkout_set_slot(text,timestamptz,integer,bigint) to service_role;
