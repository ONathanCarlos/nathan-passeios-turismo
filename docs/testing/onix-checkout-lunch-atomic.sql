-- Isolated test prototype, not a production migration or runtime route.
-- Called only after the server recomputes the active canonical lunch price.
create function public.onix_review_lunch(
  p_reserva jsonb, p_voucher jsonb, p_choice jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  req uuid := (p_voucher->>'request_id')::uuid;
  proof text := p_voucher->>'proof_hash';
  day date := (p_reserva->>'data_viagem')::date;
  people integer := (p_reserva->>'passageiros')::integer;
  issue public.reserva_voucher_emissoes;
  res_id uuid;
begin
  if req is null or proof is null or proof !~ '^[a-f0-9]{64}$' or day is null or
     people is null or people not between 1 and 8 or
     people is distinct from (p_voucher->>'total_pessoas')::integer or
     (p_reserva->>'cupom_aplicado') is not null or
     btrim(coalesce(p_reserva->>'nome',''))='' or
     btrim(coalesce(p_reserva->>'destino',''))='' or
     coalesce(p_reserva->>'telefone','') !~ '^[0-9]{7,15}$' or
     p_voucher->>'idioma' is null or p_voucher->>'idioma' not in ('pt','es','en','fr','it') or
     p_choice->'tourKeys' is distinct from '["almoco"]'::jsonb or
     p_choice->'childAges' is distinct from '[]'::jsonb or
     p_choice->'qrKey' is distinct from 'null'::jsonb or
     p_choice->'packageKey' is distinct from 'null'::jsonb or
     coalesce(p_reserva->>'valor_original','') !~ '^[0-9]{1,7}(\.[0-9]{1,2})?$' or
     coalesce(p_reserva->>'valor_com_desconto','') !~ '^[0-9]{1,7}(\.[0-9]{1,2})?$' or
     (p_reserva->>'valor_original')::numeric <= 0 or
     (p_reserva->>'valor_com_desconto')::numeric <= 0 then
    raise exception 'lunch_selection_unverified' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('onix-lunch-review:'||req::text,0));
  select * into issue from public.reserva_voucher_emissoes where request_id = req for update;
  if found then
    if issue.request_proof_hash is distinct from proof or issue.idioma is distinct from p_voucher->>'idioma' or
       issue.total_pessoas is distinct from people or not exists (
      select from public.onix_checkout_review_selections where issuance_id=issue.id and selection=p_choice
    ) or not exists (
      select from public.reservas r where r.id=issue.reserva_id
       and r.data_viagem=day and r.passageiros=people and r.cupom_aplicado is null
       and r.nome=p_reserva->>'nome' and r.telefone=p_reserva->>'telefone'
       and r.email is not distinct from p_reserva->>'email' and r.destino=p_reserva->>'destino'
       and r.valor_original=(p_reserva->>'valor_original')::numeric
       and r.valor_com_desconto=(p_reserva->>'valor_com_desconto')::numeric
    ) then raise exception 'lunch_review_retry_conflict' using errcode='22023';
    end if;
    perform public.onix_insert_checkout_review_selection(issue.id,req,proof,p_choice);
    return issue.reserva_id;
  end if;
  -- Unique issuance request_id rolls back the fresh reservation if it races
  -- a legacy caller. Never attach a selection to a WhatsApp-only reservation.
  insert into public.reservas(nome,telefone,email,destino,data_viagem,passageiros,cupom_aplicado,valor_original,valor_com_desconto,status)
  values(p_reserva->>'nome',p_reserva->>'telefone',p_reserva->>'email',p_reserva->>'destino',day,people,null,
         (p_reserva->>'valor_original')::numeric,(p_reserva->>'valor_com_desconto')::numeric,'pendente')
  returning id into res_id;
  insert into public.reserva_voucher_emissoes(reserva_id,request_id,request_proof_hash,request_expires_at,idioma,total_pessoas,status)
  values(res_id,req,proof,now()+interval '30 minutes',p_voucher->>'idioma',people,'pending') returning * into issue;
  perform public.onix_insert_checkout_review_selection(issue.id,req,proof,p_choice);
  return res_id;
end $$;
revoke execute on function public.onix_review_lunch(jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.onix_review_lunch(jsonb,jsonb,jsonb) to service_role;
