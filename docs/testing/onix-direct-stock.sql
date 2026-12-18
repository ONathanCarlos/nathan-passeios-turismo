\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
\ir ../../supabase/migrations/20261218153041_onix_test_escuna_checkout.sql
\ir ../../supabase/migrations/20261218153200_onix_test_checkout_reconcile_cooldown.sql
\ir ../../supabase/migrations/20261218153300_onix_test_direct_checkout.sql

do $$
declare d date := (now() at time zone 'America/Sao_Paulo')::date+10;
  a uuid := '10000000-0000-4000-8000-000000000001';
  b uuid := '10000000-0000-4000-8000-000000000002';
  c uuid := '10000000-0000-4000-8000-000000000003';
  denied boolean := false;
  r public.onix_test_checkouts;
begin
 if public.onix_test_slots(d) <> 50 then raise exception 'missing default 50'; end if;
 if public.onix_test_slots(d-10) <> 0 or public.onix_test_slots(d+81) <> 0 then raise exception 'outside eligibility'; end if;
 perform public.onix_test_set_day(d,3,null,null);
 begin
  perform public.onix_test_start(a,repeat('a',64),d,'Teste de grupo','teste@example.com','5511000000000',8,'{}','pix',56000,'teste');
 exception when sqlstate '22023' then
  if sqlerrm <> 'no_seats' then raise; end if;
  denied := true;
 end;
 if not denied or exists(select 1 from public.onix_test_checkouts where id=a) then raise exception 'oversize group touched database'; end if;
 r := public.onix_test_start(a,repeat('a',64),d,'Teste de grupo','teste@example.com','5511000000000',3,'{}','pix',21000,'teste');
 if r.state <> 'releasing' or public.onix_test_slots(d) <> 0 then raise exception 'exact group not held'; end if;
 perform public.onix_test_start(a,repeat('a',64),d,'Teste de grupo','teste@example.com','5511000000000',3,'{}','pix',21000,'teste');
 if public.onix_test_slots(d) <> 0 then raise exception 'duplicate decremented'; end if;
 perform public.onix_test_set_day(d,15,null,null);
 if public.onix_test_slots(d) <> 15 then raise exception 'manual input not absolute remaining'; end if;
 perform public.onix_test_set_day(d,0,null,null);
 if public.onix_test_slots(d) <> 0 or (select state from public.onix_test_checkouts where id=a)<>'releasing' then raise exception 'zero override removed held seats'; end if;
 perform public.onix_test_payment_result(a,'MOCK-A','closed',null);
 if public.onix_test_slots(d) <> 0 then raise exception 'obsolete hold credited to new snapshot'; end if;
 perform public.onix_test_payment_result(a,'MOCK-A','paid',null);
 if (select state from public.onix_test_checkouts where id=a)<>'payment_review'
  or exists(select 1 from public.onix_test_paid_delivery where checkout_id=a) then raise exception 'late paid incorrectly confirmed'; end if;
 perform public.onix_test_set_day(d,15,null,null);
 perform public.onix_test_start(b,repeat('b',64),d,'Teste cancelado','teste@example.com','5511000000000',3,'{}','pix',21000,'teste');
 if public.onix_test_slots(d) <> 12 then raise exception 'new hold not decremented'; end if;
 perform public.onix_test_payment_result(b,'MOCK-B','closed',null);
 perform public.onix_test_payment_result(b,'MOCK-B','closed',null);
 if public.onix_test_slots(d) <> 15 then raise exception 'closed must restore once in same revision'; end if;
 perform public.onix_test_start(c,repeat('c',64),d,'Teste pago','teste@example.com','5511000000000',2,'{}','pix',14000,'teste');
 perform public.onix_test_payment_result(c,'MOCK-C','paid',null);
 perform public.onix_test_payment_result(c,'MOCK-C','paid',null);
 if public.onix_test_slots(d) <> 13 or (select count(*) from public.onix_test_paid_delivery where checkout_id=c)<>2 then
  raise exception 'paid transition seat or outbox incorrect';
 end if;
 perform public.onix_test_payment_result(c,'MOCK-C','review',null);
 if public.onix_test_slots(d) <> 13 then raise exception 'review auto-reopened a seat'; end if;
end $$;

set role anon;
do $$ begin
 if has_function_privilege(current_user,'public.onix_test_start(uuid,text,date,text,text,text,integer,integer[],text,integer,text)','EXECUTE') then
  raise exception 'anon can call service-only RPC'; end if;
 if has_table_privilege(current_user,'public.onix_test_checkouts','SELECT') then raise exception 'anon can read contact'; end if;
end $$;
reset role;

select public.onix_test_set_day((now() at time zone 'America/Sao_Paulo')::date+11,3,null,null);
