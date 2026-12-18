-- Staging only. New delivery leases extend the isolated test checkout outbox.
do $onix_worker$ begin
  if current_setting('app.settings.api_url',true) like '%tznharvftwgjpkqmxleb%' then
    raise exception 'staging paid worker cannot run on live Onix';
  end if;
end $onix_worker$;
alter table public.onix_test_paid_delivery
  add column attempts integer not null default 0 check (attempts between 0 and 5),
  add column next_attempt_at timestamptz not null default now(),
  add column lease_until timestamptz,
  add column lease_token uuid,
  add column finished_at timestamptz;
alter table public.onix_test_paid_delivery add constraint onix_test_paid_delivery_outcome_check
  check (outcome in ('queued','working','accepted','blocked','failed','expired'));
create index on public.onix_test_paid_delivery(channel,outcome,next_attempt_at,created_at);

create function public.onix_test_claim_paid_deliveries(
  p_channels text[], p_limit integer, p_lease_token uuid
) returns table (id uuid, checkout_id uuid, channel text, state text, email text, day date,
  seats integer, method text, amount_cents integer, attempts integer)
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_lease_token is null or p_limit is null or p_limit not between 1 and 8 or p_channels is null then return; end if;
  -- Resend keys expire after 24 hours. Do not replay old, ambiguous requests.
  update public.onix_test_paid_delivery j
    set outcome = 'expired', finished_at = now(), lease_until = null, lease_token = null
    where j.channel = any(p_channels) and (j.outcome = 'queued' or (j.outcome = 'working' and j.lease_until < now()))
      and (j.created_at <= now() - interval '23 hours' or j.attempts >= 5);

  return query
  with candidates as (
    select j.id from public.onix_test_paid_delivery j
      join public.onix_test_checkouts c on c.id = j.checkout_id
      where c.state = 'paid' and c.paid_at is not null and j.channel = any(p_channels)
        and j.attempts < 5 and j.next_attempt_at <= now()
        and j.created_at > now() - interval '23 hours'
        and (j.outcome = 'queued' or (j.outcome = 'working' and j.lease_until < now()))
      order by j.next_attempt_at,j.created_at
      limit p_limit for update of j skip locked
  ), leased as (
    update public.onix_test_paid_delivery j
      set attempts = j.attempts + 1, outcome = 'working',
          lease_until = now() + interval '2 minutes', lease_token = p_lease_token
      from candidates where j.id = candidates.id
      returning j.*
  ) select j.id,j.checkout_id,j.channel,c.state::text,
      case when j.channel = 'customer_email' then c.email else null end,
      c.day,c.seats,c.method::text,c.amount_cents,j.attempts
    from leased j join public.onix_test_checkouts c on c.id = j.checkout_id;
end;
$$;

create function public.onix_test_finish_paid_delivery(p_job uuid,p_lease_token uuid,p_result text)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare result_count integer;
begin
  if p_result is null or p_result not in ('accepted','blocked','retry','failed') then return false; end if;
  update public.onix_test_paid_delivery j
    set outcome = case when p_result = 'retry' and j.attempts < 5 then 'queued'
                       when p_result = 'retry' then 'failed' else p_result end,
      next_attempt_at = now() + make_interval(mins => power(2,greatest(0,j.attempts-1))::integer),
      finished_at = case when p_result = 'retry' and j.attempts < 5 then null else now() end,
      lease_until = null, lease_token = null
    where j.id = p_job and j.lease_token = p_lease_token and j.outcome = 'working' and j.lease_until > now();
  get diagnostics result_count = row_count;
  return result_count = 1;
end;
$$;
revoke execute on function public.onix_test_claim_paid_deliveries(text[],integer,uuid) from public,anon,authenticated;
revoke execute on function public.onix_test_finish_paid_delivery(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.onix_test_claim_paid_deliveries(text[],integer,uuid) to service_role;
grant execute on function public.onix_test_finish_paid_delivery(uuid,uuid,text) to service_role;
