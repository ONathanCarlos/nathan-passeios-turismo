-- Isolated test blueprint only. Does not install extensions, create secrets,
-- register a cron job, or dial a service when it is loaded.
create schema onix_checkout_job;
revoke all on schema onix_checkout_job from public,anon,authenticated,service_role;

create function onix_checkout_job.stage_tick(p_pinned_origin text)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_endpoints text[];
  v_secrets text[];
  v_origin text;
  v_secret text;
begin
  select array_agg(decrypted_secret) into v_endpoints
    from vault.decrypted_secrets where name='onix_checkout_stage_reconcile_origin';
  select array_agg(decrypted_secret) into v_secrets
    from vault.decrypted_secrets where name='onix_checkout_stage_reconcile_bearer';
  if coalesce(cardinality(v_endpoints),0) <> 1 or coalesce(cardinality(v_secrets),0) <> 1 then
    raise exception 'stage_reconcile_not_configured';
  end if;
  v_origin := v_endpoints[1];
  v_secret := v_secrets[1];
  -- Pinned Supabase staging origin only; no arbitrary path, host, LAN,
  -- insecure target, override, legacy or current public payment backend.
  if v_origin is null or v_origin !~ '^https://[a-z0-9]{20}\.supabase\.co$' or
     v_origin is distinct from p_pinned_origin or
     v_origin = 'https://tznharvftwgjpkqmxleb.supabase.co' or
     v_secret is null or length(v_secret) not between 32 and 256 or v_secret !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'stage_reconcile_not_configured';
  end if;
  -- Return only the asynchronous request id, never credentials or records.
  return net.http_post(
    url := v_origin || '/functions/v1/onix-checkout',
    body := jsonb_build_object('action','reconcile_existing'),
    headers := jsonb_build_object('Authorization','Bearer '||v_secret,'Content-Type','application/json','X-Onix-Sweep','v1'),
    timeout_milliseconds := 10000
  );
end $$;

revoke all on function onix_checkout_job.stage_tick(text) from public,anon,authenticated,service_role;
-- The isolated DB operator who owns the function may use it from Cron.
-- Use one named job, every minute, with an explicitly pinned stage origin;
-- do not run a SQL command containing any bearer, live URL, or customer data.
