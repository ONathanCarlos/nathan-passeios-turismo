-- Disposable PostgreSQL only; apply both checkout and delivery migrations first.
begin;
do $$
declare
  paid constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  pending constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  lease constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  next_lease constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  email_job uuid;
  push_job uuid;
  row_count integer;
  queue_row record;
begin
  insert into public.onix_test_checkout_days(day,seats,base_cents)
    values ('2099-05-03',20,10000);
  insert into public.onix_test_checkouts(id,proof_hash,day,customer_name,email,phone,adults,seats,method,amount_cents,state,paid_at,terms_version)
    values (paid,repeat('a',64),'2099-05-03','Teste A','paid@example.test','5522123456789',2,2,'pix',20000,'paid',now(),'fixture'),
           (pending,repeat('b',64),'2099-05-03','Teste B','never@example.test','5522123456789',2,2,'pix',20000,'pending',null,'fixture');
  insert into public.onix_test_paid_delivery(checkout_id,channel)
    values (paid,'customer_email') returning id into email_job;
  insert into public.onix_test_paid_delivery(checkout_id,channel)
    values (paid,'admin_push') returning id into push_job;
  insert into public.onix_test_paid_delivery(checkout_id,channel)
    values (pending,'customer_email');

  select * into queue_row from public.onix_test_claim_paid_deliveries(array['admin_push'],8,lease) where id = push_job;
  if not found or queue_row.email is not null or queue_row.attempts <> 1 then
    raise exception 'invalid push claim or private recipient leaked';
  end if;
  if public.onix_test_finish_paid_delivery(push_job,next_lease,'accepted') then
    raise exception 'unrelated lease was able to finalize';
  end if;
  if not public.onix_test_finish_paid_delivery(push_job,lease,'accepted') then
    raise exception 'valid lease could not finalize';
  end if;
  select count(*) into row_count from public.onix_test_claim_paid_deliveries(array['admin_push'],8,next_lease) where id = push_job;
  if row_count <> 0 then raise exception 'accepted push was claimed twice'; end if;

  select count(*) into row_count from public.onix_test_claim_paid_deliveries(array['customer_email'],8,lease)
    where checkout_id in (paid,pending);
  if row_count <> 1 then raise exception 'expected paid checkout only'; end if;
  if not public.onix_test_finish_paid_delivery(email_job,lease,'retry') then
    raise exception 'failed to queue retry';
  end if;
  select count(*) into row_count from public.onix_test_claim_paid_deliveries(array['customer_email'],8,next_lease) where id=email_job;
  if row_count <> 0 then raise exception 'retry was claimable immediately'; end if;
  update public.onix_test_paid_delivery set next_attempt_at=now() - interval '1 second' where id = email_job;
  select * into queue_row from public.onix_test_claim_paid_deliveries(array['customer_email'],8,next_lease) where id = email_job;
  if not found or queue_row.email <> 'paid@example.test' or queue_row.attempts <> 2 then
    raise exception 'retry did not claim the same logical job';
  end if;
  if not public.onix_test_finish_paid_delivery(email_job,next_lease,'accepted') then
    raise exception 'retry not finalized';
  end if;
  update public.onix_test_paid_delivery set outcome='queued',created_at=now()-interval '24 hours' where id=email_job;
  select count(*) into row_count from public.onix_test_claim_paid_deliveries(array['customer_email'],8,lease) where id=email_job;
  if row_count <> 0 or not exists (select 1 from public.onix_test_paid_delivery where id=email_job and outcome='expired') then
    raise exception 'outdated email could be resent';
  end if;
  if has_function_privilege('anon','public.onix_test_claim_paid_deliveries(text[],integer,uuid)','EXECUTE') or
     has_function_privilege('authenticated','public.onix_test_finish_paid_delivery(uuid,uuid,text)','EXECUTE') or
     not has_function_privilege('service_role','public.onix_test_finish_paid_delivery(uuid,uuid,text)','EXECUTE') then
    raise exception 'invalid delivery grants';
  end if;
end;
$$;
rollback;
