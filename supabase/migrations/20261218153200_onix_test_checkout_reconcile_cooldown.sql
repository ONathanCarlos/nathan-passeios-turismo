-- One public-proof holder can reconcile with the provider at most once per
-- 30 seconds across all sessions; only service_role can write the cooldown.
alter table public.onix_test_checkouts
  add column next_customer_reconcile_at timestamptz not null default '-infinity';
