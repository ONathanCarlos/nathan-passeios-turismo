-- One explicitly enrolled Android phone. Values must not be readable through the public API.
create table if not exists public.onix_android_booking_push (
  slot smallint primary key default 1 check (slot = 1),
  endpoint text not null check (char_length(endpoint) <= 2048),
  p256dh text not null check (char_length(p256dh) = 87),
  auth text not null check (char_length(auth) = 22),
  enrolled_at timestamptz not null default now(),
  window_started_at timestamptz not null default now(),
  window_count smallint not null default 0 check (window_count between 0 and 12),
  last_event uuid
);
alter table public.onix_android_booking_push enable row level security;
revoke all on table public.onix_android_booking_push from public, anon, authenticated;
grant select, insert, update, delete on table public.onix_android_booking_push to service_role;

-- Bound fake-booking floods and suppress immediate retries of the same signed event.
-- Does not affect booking writes. No notification is sent until an ADM opts in.
create or replace function public.claim_onix_android_booking_notice(event_id uuid)
returns table(endpoint text, p256dh text, auth text)
language sql
security invoker
set search_path = ''
as $$
  update public.onix_android_booking_push as d
     set window_count = case when d.window_started_at < now() - interval '1 minute' then 1 else d.window_count + 1 end,
         window_started_at = case when d.window_started_at < now() - interval '1 minute' then now() else d.window_started_at end,
         last_event = event_id
   where d.slot = 1 and event_id is not null and d.last_event is distinct from event_id
     and (d.window_count < 12 or d.window_started_at < now() - interval '1 minute')
  returning d.endpoint, d.p256dh, d.auth
$$;
revoke all on function public.claim_onix_android_booking_notice(uuid) from public, anon, authenticated;
grant execute on function public.claim_onix_android_booking_notice(uuid) to service_role;
