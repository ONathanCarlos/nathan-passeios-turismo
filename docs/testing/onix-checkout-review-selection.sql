-- Sandbox fixture only. Do not place in production migration folders yet.
-- Expected caller: authenticated internal Edge reservation workflow after it
-- independently validates package/QR policy and shows the review amount.
create table public.onix_checkout_review_selections (
  issuance_id uuid primary key references public.reserva_voucher_emissoes(id) on delete cascade,
  selection jsonb not null,
  created_at timestamptz not null default statement_timestamp(),
  check (jsonb_typeof(selection) = 'object' and selection->'version' = '1'::jsonb)
);
alter table public.onix_checkout_review_selections enable row level security;
revoke all on public.onix_checkout_review_selections from public, anon, authenticated, service_role;
grant select,insert on public.onix_checkout_review_selections to service_role;

create function public.onix_insert_checkout_review_selection(
  p_issuance uuid, p_request uuid, p_proof_hash text, p_choice jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  issue public.reserva_voucher_emissoes;
  reservation public.reservas;
  previous jsonb;
  terms_keys jsonb;
  keys jsonb;
  ages jsonb;
  package_key text;
  qr_key text;
  payment_method text;
begin
  if p_issuance is null or p_request is null or p_proof_hash is null or
    p_proof_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'selection_unverified' using errcode = '22023';
  end if;
  -- Serialize against existing issue_reserva_vouchers, which updates this row.
  select * into issue from public.reserva_voucher_emissoes
    where id=p_issuance and request_id=p_request and request_proof_hash=p_proof_hash
    for update;
  if not found or issue.request_expires_at <= statement_timestamp() then
    raise exception 'selection_unverified' using errcode = '22023';
  end if;
  select selection into previous from public.onix_checkout_review_selections where issuance_id=issue.id;
  if found then
    if previous is distinct from p_choice then
      raise exception 'review_selection_conflict' using errcode = '22023';
    end if;
    return previous;
  end if;
  if issue.status <> 'pending' then
    raise exception 'review_selection_missing' using errcode = '22023';
  end if;
  if p_choice is null or jsonb_typeof(p_choice) <> 'object' or
     not (p_choice ?& array['version','date','tourKeys','adults','childAges','packageKey','qrKey','method']) or
     (p_choice - array['version','date','tourKeys','adults','childAges','packageKey','qrKey','method']) <> '{}'::jsonb or
     p_choice->'version' <> '1'::jsonb or
     jsonb_typeof(p_choice->'date') <> 'string' or
     jsonb_typeof(p_choice->'adults') <> 'number' or
     jsonb_typeof(p_choice->'tourKeys') <> 'array' or
     jsonb_typeof(p_choice->'childAges') <> 'array' or
     jsonb_typeof(p_choice->'packageKey') not in ('string','null') or
     jsonb_typeof(p_choice->'qrKey') not in ('string','null') or
     jsonb_typeof(p_choice->'method') <> 'string' then
    raise exception 'selection_unverified' using errcode = '22023';
  end if;
  keys := p_choice->'tourKeys';
  ages := p_choice->'childAges';
  package_key := p_choice->>'packageKey';
  qr_key := p_choice->>'qrKey';
  payment_method := p_choice->>'method';
  if jsonb_array_length(keys) not between 1 and 12 or jsonb_array_length(ages)>99 or
    payment_method not in ('pix','credit') or
    (package_key is not null and package_key !~ '^[a-z0-9_-]{1,120}$') or
    (qr_key is not null and qr_key !~ '^qr(5|10|20)(-[a-z0-9_-]{1,80})?$') or
    (package_key is not null and qr_key is not null) or
    (package_key is null and jsonb_array_length(keys)<>1) or
    exists (select from jsonb_array_elements(keys) k(value)
      where jsonb_typeof(k.value)<>'string' or k.value#>>'{}' !~ '^[a-z0-9_-]{1,80}$' or
      (k.value#>>'{}') ~ '(^|[_-])lancha($|[_-])') or
    (select count(distinct k.value) from jsonb_array_elements(keys) k(value)) <> jsonb_array_length(keys) or
    exists (select from jsonb_array_elements(ages) a(value)
      where jsonb_typeof(a.value)<>'number' or a.value#>>'{}' !~ '^([0-9]|1[0-7])$') then
    raise exception 'selection_unverified' using errcode = '22023';
  end if;
  select * into reservation from public.reservas where id=issue.reserva_id;
  if not found or reservation.status <> 'pendente' or
     to_jsonb(reservation.data_viagem) is distinct from p_choice->'date' or
     to_jsonb(reservation.passageiros) is distinct from p_choice->'adults' or
     reservation.passageiros is null or reservation.passageiros < 1 or
     reservation.passageiros + jsonb_array_length(ages) <> issue.total_pessoas then
    raise exception 'selection_unverified' using errcode = '22023';
  end if;
  if package_key is not null and not exists (
    select from public.pacotes p where p.key=package_key and p.ativo and to_jsonb(p.tour_keys)=keys
  ) then raise exception 'selection_unverified' using errcode = '22023';
  end if;
  if qr_key is not null and (reservation.cupom_aplicado is not null or keys='["almoco"]'::jsonb or not exists (
    select from public.modais q where q.key=qr_key and q.ativo
  )) then raise exception 'selection_unverified' using errcode = '22023';
  end if;
  if keys <> '["almoco"]'::jsonb or package_key is not null then
    select tour_keys into terms_keys from public.booking_terms_acceptances
      where reserva_id=issue.reserva_id and context='reservation' order by accepted_at desc,id desc limit 1;
    if terms_keys is distinct from keys then raise exception 'terms_unverified' using errcode = '22023';
    end if;
  end if;
  -- The canonical keys above must match the actual issued items when
  -- checkout later reads this draft. This does not change voucher issuance.
  insert into public.onix_checkout_review_selections(issuance_id,selection) values(issue.id,p_choice);
  return p_choice;
end $$;

revoke execute on function public.onix_insert_checkout_review_selection(uuid,uuid,text,jsonb)
  from public,anon,authenticated;
grant execute on function public.onix_insert_checkout_review_selection(uuid,uuid,text,jsonb) to service_role;
