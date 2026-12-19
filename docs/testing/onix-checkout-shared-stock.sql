-- A test using fictitious reservation and voucher IDs in the same database as checkout.
do $$
declare
  a uuid := '32111111-1111-4111-8111-111111111111';
  b uuid := '32111111-1111-4111-8111-111111111112';
  c uuid := '32111111-1111-4111-8111-111111111113';
  s public.onix_checkout_slots;
  depart timestamptz := now()+interval '4 days';
  d date := (depart at time zone 'America/Sao_Paulo')::date;
  h text := repeat('4',64);
begin
  insert into public.reservas(id) values(a),(b),(c);
  insert into public.reserva_voucher_emissoes values(a,a,'issued'),(b,b,'issued'),(c,c,'issued');
  insert into public.reserva_passeios values(a,'escuna',d),(b,'escuna',d),(c,'escuna',d);
  s := public.onix_checkout_set_slot('escuna',depart,1,null);
  perform public.onix_checkout_manual_confirmation(a,'escuna',d,s.id,1,0,true);
  -- Retrying the same ADM action must not deduct the seat twice.
  perform public.onix_checkout_manual_confirmation(a,'escuna',d,s.id,1,0,true);
  if (select remaining from public.onix_checkout_slots where id=s.id)<>0 then raise exception 'wrong shared balance'; end if;
  begin
    perform public.onix_checkout_hold(b,b,h,7000,1,'pix',array[s.id]);
    raise exception 'shopper could buy the occupied seat';
  exception when others then if sqlerrm<>'insufficient_seats' then raise; end if; end;
  begin
    perform public.onix_checkout_hold(a,a,h,7000,1,'pix',array[s.id]);
    raise exception 'a manually confirmed request could pay online again';
  exception when others then if sqlerrm<>'reservation_already_confirmed_manually' then raise; end if; end;
  perform public.onix_checkout_manual_confirmation(a,'escuna',d,s.id,0,0,false);
  perform public.onix_checkout_manual_confirmation(a,'escuna',d,s.id,0,0,false);
  if (select remaining from public.onix_checkout_slots where id=s.id)<>1 then raise exception 'wrong reversal'; end if;
  perform public.onix_checkout_hold(b,b,h,7000,1,'pix',array[s.id]);
  begin
    perform public.onix_checkout_manual_confirmation(c,'escuna',d,s.id,1,0,true);
    raise exception 'ADM could take a seat held by checkout';
  exception when others then if sqlerrm<>'insufficient_seats' then raise; end if; end;
  begin
    perform public.onix_checkout_manual_confirmation(b,'escuna',d,s.id,1,0,true);
    raise exception 'ADM could change the reservation while payment is pending';
  exception when others then if sqlerrm<>'checkout_in_progress' then raise; end if; end;
end $$;
