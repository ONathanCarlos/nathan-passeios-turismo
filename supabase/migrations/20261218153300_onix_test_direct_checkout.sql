-- Staging only. The ADM sets the absolute number of seats offered today,
-- not a total from which confirmations/holds are deducted again.
alter table public.onix_test_checkout_days
 add column remaining_seats int,
 add column stock_revision bigint not null default 0;
alter table public.onix_test_checkouts add column hold_revision bigint;
update public.onix_test_checkout_days d
 set remaining_seats=greatest(0,d.seats-coalesce((select sum(c.seats) from public.onix_test_checkouts c
     where c.day=d.day and c.state in ('releasing','pending','paid','payment_review')),0))::int;
update public.onix_test_checkouts set hold_revision=0 where state in ('releasing','pending') and released_at is not null;
alter table public.onix_test_checkout_days
 alter column remaining_seats set not null,
 alter column remaining_seats set default 50,
 add check(remaining_seats between 0 and 50);

create function public.onix_test_eligible_day(p_day date) returns boolean
language sql stable security invoker set search_path='' as $$
 select p_day between (now() at time zone 'America/Sao_Paulo')::date + 1 and (now() at time zone 'America/Sao_Paulo')::date + 90
$$;

create or replace function public.onix_test_slots(p_day date) returns integer
language sql stable security invoker set search_path='' as $$
 select case when public.onix_test_eligible_day(p_day) then coalesce(
   (select remaining_seats from public.onix_test_checkout_days where day=p_day),50) else 0 end
$$;

create or replace function public.onix_test_set_day(p_day date,p_seats int,p_base int,p_central boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if public.onix_test_eligible_day(p_day) is not true or p_seats is null or p_seats not between 0 and 50 then
  raise exception 'invalid_day' using errcode='22023';
 end if;
 insert into public.onix_test_checkout_days(day,seats,base_cents,central_pier,remaining_seats,stock_revision)
 values(p_day,50,coalesce(p_base,7000),coalesce(p_central,false),p_seats,1)
 on conflict(day) do update set remaining_seats=excluded.remaining_seats,
  base_cents=coalesce(p_base,onix_test_checkout_days.base_cents),
  central_pier=coalesce(p_central,onix_test_checkout_days.central_pier),
  stock_revision=onix_test_checkout_days.stock_revision+1;
end $$;

-- Both legacy recovery and new direct checkout use this same row-locked hold.
create or replace function public.onix_test_release(p_id uuid) returns public.onix_test_checkouts
language plpgsql security invoker set search_path='' as $$
declare r public.onix_test_checkouts; stock public.onix_test_checkout_days; fare int;
begin
 select * into r from public.onix_test_checkouts where id=p_id;
 if not found then raise exception 'checkout_not_found' using errcode='22023'; end if;
 select * into stock from public.onix_test_checkout_days where day=r.day for update;
 select * into r from public.onix_test_checkouts where id=p_id for update;
 if r.state='releasing' then return r; end if;
 if r.state<>'review' then raise exception 'already_released' using errcode='22023'; end if;
 if public.onix_test_eligible_day(r.day) is not true then raise exception 'past_tour' using errcode='22023'; end if;
 if stock.remaining_seats < r.seats then raise exception 'no_seats' using errcode='22023'; end if;
 fare := stock.base_cents*r.adults+round(stock.base_cents::numeric/2)::int*(
  select count(*) from unnest(r.child_ages) a where a>=6);
 fare := (case when r.method='credit' then round(fare::numeric*1.10)::int else fare end)
   + (case when stock.central_pier then 500*(r.adults+(select count(*) from unnest(r.child_ages) a where a>=5)) else 0 end);
 if fare<>r.amount_cents then raise exception 'quote_changed_rebook' using errcode='22023'; end if;
 update public.onix_test_checkout_days set remaining_seats=remaining_seats-r.seats where day=r.day;
 update public.onix_test_checkouts
 set state='releasing',released_at=now(),expires_at=now()+interval '30 minutes',hold_revision=stock.stock_revision
 where id=p_id returning * into r;
 return r;
end $$;

create function public.onix_test_start(p_id uuid,p_proof text,p_day date,p_name text,p_email text,p_phone text,
 p_adults int,p_ages int[],p_method text,p_expected int,p_terms text)
returns public.onix_test_checkouts language plpgsql security invoker set search_path='' as $$
declare r public.onix_test_checkouts;
begin
 if public.onix_test_eligible_day(p_day) is not true then raise exception 'invalid_day' using errcode='22023'; end if;
 if p_ages is null or exists(select 1 from unnest(p_ages) a where a is null or a not between 0 and 10) then
  raise exception 'invalid_input' using errcode='22023'; end if;
 insert into public.onix_test_checkout_days(day,seats,base_cents,central_pier,remaining_seats)
 values(p_day,50,7000,false,50) on conflict(day) do nothing;
 -- Consistent lock order: day before checkout.
 perform 1 from public.onix_test_checkout_days where day=p_day for update;
 insert into public.onix_test_checkouts(id,proof_hash,day,customer_name,email,phone,
   adults,child_ages,seats,method,amount_cents,terms_version)
 values(p_id,p_proof,p_day,p_name,p_email,p_phone,p_adults,p_ages,p_adults+cardinality(p_ages),p_method,p_expected,p_terms)
 on conflict(id) do nothing;
 select * into r from public.onix_test_checkouts where id=p_id;
 if r.proof_hash<>p_proof or r.day<>p_day then raise exception 'checkout_not_found' using errcode='22023'; end if;
 if r.state='review' then return public.onix_test_release(p_id); end if;
 return r;
end $$;

create or replace function public.onix_test_payment_result(p_id uuid,p_order text,p_result text,p_ui jsonb default null)
returns public.onix_test_checkouts
language plpgsql security invoker set search_path='' as $$
declare r public.onix_test_checkouts; next_state text; held_day date;
begin
 select day into held_day from public.onix_test_checkouts where id=p_id;
 if not found then raise exception 'order_mismatch' using errcode='22023'; end if;
 perform 1 from public.onix_test_checkout_days where day=held_day for update;
 select * into r from public.onix_test_checkouts where id=p_id for update;
 if not found or r.state='review' or (r.gateway_order is not null and r.gateway_order<>p_order) then
   raise exception 'order_mismatch' using errcode='22023';
 end if;
 if p_result not in ('paid','pending','closed','review') then raise exception 'unknown_transition' using errcode='22023'; end if;
 if r.state='paid' then
   if p_result in ('closed','review') then
     update public.onix_test_checkouts set state='payment_review',payment_ui=null where id=p_id returning * into r;
   end if;
   return r;
 end if;
 if r.state='payment_review' then return r; end if;
 if r.state='closed' then
   if p_result='paid' then
     update public.onix_test_checkouts set state='payment_review',payment_ui=null where id=p_id returning * into r;
   end if;
   return r;
 end if;
 next_state := case
   when p_result='review' then 'payment_review'
   when p_result='paid' and (r.expires_at is null or now()>r.expires_at) then 'payment_review'
   else p_result end;
 update public.onix_test_checkouts set state=next_state,gateway_order=p_order,
   payment_ui=case when next_state='pending' then coalesce(p_ui,payment_ui) else null end,
   paid_at=case when next_state='paid' then now() else null end
 where id=p_id returning * into r;
 if r.state='closed' and r.hold_revision is not null then
   -- Older holds may have been excluded from a newer operator snapshot.
   -- Do not infer new seats against that snapshot.
   update public.onix_test_checkout_days set remaining_seats=least(50,remaining_seats+r.seats)
   where day=r.day and stock_revision=r.hold_revision;
 end if;
 if r.state='paid' then
   insert into public.onix_test_paid_delivery(checkout_id,channel)
   values(p_id,'admin_push'),(p_id,'customer_email') on conflict(checkout_id,channel) do nothing;
 end if;
 return r;
end $$;

revoke execute on function public.onix_test_eligible_day(date),
 public.onix_test_start(uuid,text,date,text,text,text,int,int[],text,int,text) from public,anon,authenticated;
grant execute on function public.onix_test_eligible_day(date),
 public.onix_test_start(uuid,text,date,text,text,text,int,int[],text,int,text) to service_role;
