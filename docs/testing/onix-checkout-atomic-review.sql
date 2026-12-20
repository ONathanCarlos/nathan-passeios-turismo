-- Fixture-only wrapper for the non-lunch first review. Do not deploy from here.
-- Run after the legacy reservation/terms SQL and checkout-review-selection.sql.
create function public.onix_create_review_with_terms_v1(
  p_reserva jsonb, p_terms jsonb, p_voucher jsonb, p_choice jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_terms_request uuid;
  v_voucher_request uuid;
  v_id uuid;
  v_existing_id uuid;
  v_hash text;
  v_previous_hash text;
  v_proof text;
  v_language text;
  v_total integer;
  v_terms jsonb;
  v_issue public.reserva_voucher_emissoes;
begin
  if jsonb_typeof(p_reserva) is distinct from 'object' or
     jsonb_typeof(p_terms) is distinct from 'object' or
     jsonb_typeof(p_voucher) is distinct from 'object' or
     jsonb_typeof(p_choice) is distinct from 'object' or
     p_terms->'accepted' is distinct from 'true'::jsonb or
     jsonb_typeof(p_terms->'tour_keys') is distinct from 'array' or
     p_terms->'tour_keys'='["almoco"]'::jsonb or
     p_choice->'tourKeys' is distinct from p_terms->'tour_keys' or
     p_choice->>'packageKey' is distinct from p_terms->>'package_key' or
     coalesce(p_terms->>'version','')='' then
    raise exception 'selection_unverified' using errcode='22023';
  end if;
  v_terms_request := (p_terms->>'request_id')::uuid;
  v_voucher_request := (p_voucher->>'request_id')::uuid;
  v_proof := p_voucher->>'proof_hash';
  v_language := p_voucher->>'idioma';
  v_total := (p_voucher->>'total_pessoas')::integer;
  if v_terms_request is null or v_voucher_request is null or
     coalesce(v_proof,'') !~ '^[a-f0-9]{64}$' or
     v_language is null or v_language not in ('pt','es','en','fr','it') or
     v_language is distinct from p_terms->>'language' or
     v_total is null or v_total not between 1 and 100 then
    raise exception 'selection_unverified' using errcode='22023';
  end if;
  -- Never trust a supplied payload_hash. Domain-separated canonical JSON
  -- includes the normalized party, QR, package, method and original proof.
  v_hash := encode(sha256(convert_to(jsonb_build_array(
    'onix-first-checkout-review-v1', p_reserva, p_terms->'version',
    p_terms->'language', p_terms->'tour_keys', p_terms->'package_key',
    p_terms->'request_id', p_voucher, p_choice
  )::text,'UTF8')),'hex');
  v_terms := p_terms || jsonb_build_object('payload_hash',v_hash);

  -- Match the legacy terms RPC locking order; repeated calls in the same
  -- transaction may safely reacquire this advisory lock.
  perform pg_advisory_xact_lock(hashtextextended(v_terms_request::text,0));
  select reserva_id,payload_hash into v_existing_id,v_previous_hash
    from public.booking_terms_acceptances
    where request_id=v_terms_request and version=p_terms->>'version' and context='reservation';

  if found then
    if v_existing_id is null or v_previous_hash is distinct from v_hash then
      raise exception 'review_selection_conflict' using errcode='22023';
    end if;
    select * into v_issue from public.reserva_voucher_emissoes
      where reserva_id=v_existing_id and request_id=v_voucher_request and request_proof_hash=v_proof for update;
    if not found or v_issue.request_expires_at <= statement_timestamp() or not exists (
      select from public.onix_checkout_review_selections
      where issuance_id=v_issue.id and selection=p_choice
    ) then
      raise exception 'review_selection_missing' using errcode='22023';
    end if;
    return v_existing_id;
  end if;

  -- Do not use an upsert or a deduplicating voucher creator for the NEW
  -- path here: an old unmatched pre-reserva must never acquire these facts.
  -- If a legacy write races with the same voucher request, the unique
  -- constraint rejects one transaction and rolls back its reservation.
  insert into public.reservas(
    nome,telefone,email,destino,data_viagem,passageiros,cupom_aplicado,
    valor_original,valor_com_desconto,status
  ) values (
    p_reserva->>'nome',p_reserva->>'telefone',p_reserva->>'email',p_reserva->>'destino',
    (p_reserva->>'data_viagem')::date,(p_reserva->>'passageiros')::integer,
    p_reserva->>'cupom_aplicado',(p_reserva->>'valor_original')::numeric,
    (p_reserva->>'valor_com_desconto')::numeric,'pendente'
  ) returning id into v_id;

  insert into public.reserva_voucher_emissoes(
    reserva_id,request_id,request_proof_hash,request_expires_at,idioma,total_pessoas,status
  ) values(v_id,v_voucher_request,v_proof,now()+interval '30 minutes',v_language,v_total,'pending')
  returning * into v_issue;

  -- The legacy terms RPC reuses the challenge we just inserted; it
  -- checks the terms version and records the normal acceptance row.
  v_existing_id := public.create_reserva_with_terms(p_reserva,v_terms,p_voucher);
  if v_existing_id is distinct from v_id then
    raise exception 'review_selection_conflict' using errcode='22023';
  end if;
  perform public.onix_insert_checkout_review_selection(v_issue.id,v_voucher_request,v_proof,p_choice);
  return v_id;
end $$;
revoke execute on function public.onix_create_review_with_terms_v1(jsonb,jsonb,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.onix_create_review_with_terms_v1(jsonb,jsonb,jsonb,jsonb)
  to service_role;
