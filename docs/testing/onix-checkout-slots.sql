-- Standalone fixture test; execute ONLY in disposable PGlite/PG after creating
-- roles + synthetic public.reservas(id uuid) and applying the slots migration.
do $$
declare
  a uuid := '22111111-1111-4111-8111-111111111111';
  b uuid := '22111111-1111-4111-8111-111111111112';
  c uuid := '22111111-1111-4111-8111-111111111113';
  d uuid := '22111111-1111-4111-8111-111111111114';
  s public.onix_checkout_slots;
  t public.onix_checkout_slots;
  o public.onix_checkout_orders;
  h text := repeat('1',64);
  oa text := 'ORDTST' || repeat('1',26);
  ob text := 'ORDTST' || repeat('2',26);
  oc text := 'ORDTST' || repeat('3',26);
  depart timestamptz := now()+interval '1 day';
begin
  insert into public.reservas(id) values(a),(b),(c),(d);
  s := public.onix_checkout_set_slot('escuna',depart,3,null);
  t := public.onix_checkout_set_slot('catamara',depart,1,null);

  begin
    perform public.onix_checkout_hold(a,a,h,7700,8,'credit',array[s.id]);
    raise exception 'accepted oversized group';
  exception when others then
    if sqlerrm <> 'insufficient_seats' then raise; end if;
  end;
  begin
    perform public.onix_checkout_hold(a,a,h,7700,2,'credit',array[s.id,t.id]);
    raise exception 'accepted oversized package group';
  exception when others then
    if sqlerrm <> 'insufficient_seats' then raise; end if;
  end;
  if (select remaining from public.onix_checkout_slots where id=s.id) <> 3 or
     (select count(*) from public.onix_checkout_orders) <> 0 then raise exception 'package not atomic'; end if;
  o := public.onix_checkout_hold(a,a,h,7700,1,'credit',array[s.id,t.id]);
  if o.state <> 'pending' then raise exception 'must be pending before verification'; end if;
  o := public.onix_checkout_hold(a,a,h,7700,1,'credit',array[t.id,s.id]);
  if (select remaining from public.onix_checkout_slots where id=s.id) <> 2 or
     (select remaining from public.onix_checkout_slots where id=t.id) <> 0 then raise exception 'duplicate hold'; end if;
  begin
    perform public.onix_checkout_hold(a,a,h,7701,1,'credit',array[s.id,t.id]);
    raise exception 'idempotency accepted changed price';
  exception when others then
    if sqlerrm <> 'checkout_request_conflict' then raise; end if;
  end;
  begin
    perform public.onix_checkout_set_slot('escuna',depart,15,s.revision);
    raise exception 'stale ADM edit succeeded';
  exception when others then
    if sqlerrm <> 'slot_changed_refresh' then raise; end if;
  end;
  select * into s from public.onix_checkout_slots where id=s.id;
  s := public.onix_checkout_set_slot('escuna',depart,15,s.revision);
  o := public.onix_checkout_record_result(a,oa,'closed');
  o := public.onix_checkout_record_result(a,oa,'closed');
  if (select remaining from public.onix_checkout_slots where id=s.id) <> 15 or
     (select remaining from public.onix_checkout_slots where id=t.id) <> 1 then raise exception 'return stock applied to wrong snapshot or applied twice'; end if;
  o := public.onix_checkout_record_result(a,oa,'paid');
  if o.state <> 'payment_review' then raise exception 'late approval not flagged'; end if;
  o := public.onix_checkout_hold(b,b,h,14000,2,'pix',array[s.id]);
  o := public.onix_checkout_record_result(b,ob,'paid');
  o := public.onix_checkout_record_result(b,ob,'paid');
  o := public.onix_checkout_record_result(b,ob,'pending');
  if o.state <> 'paid' or (select count(*) from public.onix_checkout_events where order_id=b) <> 2
     or (select remaining from public.onix_checkout_slots where id=s.id) <> 13 then raise exception 'paid/outbox not idempotent'; end if;
  o := public.onix_checkout_record_result(b,ob,'payment_review');
  if o.state <> 'payment_review' or (select remaining from public.onix_checkout_slots where id=s.id) <> 13
     then raise exception 'reversal must be checked manually'; end if;
  o := public.onix_checkout_hold(c,c,h,14000,2,'pix',array[s.id]);
  update public.onix_checkout_orders set hold_until=now()-interval '1 minute' where id=c;
  o := public.onix_checkout_record_result(c,oc,'pending');
  if (select remaining from public.onix_checkout_slots where id=s.id) <> 11 then raise exception 'local timer released seats'; end if;
  o := public.onix_checkout_record_result(c,oc,'closed');
  if (select remaining from public.onix_checkout_slots where id=s.id) <> 13 then raise exception 'verified cancellation failed to release'; end if;
  begin
    perform public.onix_checkout_set_slot('lancha_privada', depart, 8, null);
    raise exception 'lancha was included';
  exception when check_violation then null;
  end;
  if has_table_privilege('anon','public.onix_checkout_orders','SELECT') or
     has_table_privilege('authenticated','public.onix_checkout_orders','UPDATE') or
     has_function_privilege('anon','public.onix_checkout_record_result(uuid,text,text)','EXECUTE') then
    raise exception 'public can access private payment data or status mutation';
  end if;
end $$;
