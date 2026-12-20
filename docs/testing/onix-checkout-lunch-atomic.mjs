// Local disposable PostgreSQL only. No app credentials or calls.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
const deps = process.env.ONIX_E2E_DEPS;
assert.ok(deps);
const { PGlite } = createRequire(path.join(deps,'package.json'))('@electric-sql/pglite');
const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.reservas(id uuid primary key default gen_random_uuid(),
      nome text,telefone text,email text,destino text,data_viagem date,passageiros integer,
      cupom_aplicado text,valor_original numeric,valor_com_desconto numeric,status text);
    create table public.pacotes(key text primary key,ativo boolean,tour_keys text[]);
    create table public.modais(key text primary key,ativo boolean);
    grant select, insert on public.reservas to service_role;
    grant select on public.pacotes,public.modais to service_role;
  `);
  for (const source of [
    'supabase/migrations/20261104120000_add_secure_reservation_vouchers.sql',
    'supabase/migrations/20261110003000_add_booking_terms_acceptance.sql',
    'docs/testing/onix-checkout-review-selection.sql',
    'docs/testing/onix-checkout-lunch-atomic.sql',
  ]) await db.exec(await readFile(source,'utf8'));
  const date='2099-07-03', proof='a'.repeat(64);
  const req=n=>'d3000000-0000-4000-8000-'+String(n).padStart(12,'0');
  const reservation={nome:'Grupo Teste',telefone:'5500000000000',destino:'Almoço fictício',data_viagem:date,passageiros:3,valor_original:'30.75',valor_com_desconto:'33.84'};
  const voucher={request_id:req(1),proof_hash:proof,idioma:'pt',total_pessoas:3};
  const choice={version:1,date,tourKeys:['almoco'],adults:3,childAges:[],packageKey:null,qrKey:null,method:'credit'};
  const review=async (r=reservation,v=voucher,c=choice)=>(await db.query(
    'select public.onix_review_lunch($1::jsonb,$2::jsonb,$3::jsonb) as id',
    [JSON.stringify(r),JSON.stringify(v),JSON.stringify(c)])).rows[0].id;
  await db.exec('set role service_role');
  const id=await review();
  assert.equal(await review(),id);
  await assert.rejects(review({...reservation,valor_com_desconto:'33.83'}),/retry_conflict/);
  await assert.rejects(review(reservation,voucher,{...choice,method:'pix'}),/retry_conflict/);
  await assert.rejects(review(reservation,{...voucher,request_id:req(2)},{...choice,date:'2099-07-04'}),/selection_unverified/);
  for (const table of ['reservas','reserva_voucher_emissoes','onix_checkout_review_selections']) {
    assert.equal((await db.query('select count(*)::int as n from public.'+table)).rows[0].n,1);
  }
  await db.query('select public.create_reserva_voucher_request($1,$2,$3,$4,null,$5,$6,3,null,30.75,33.84,\'pt\',3)',
    [req(3),proof,reservation.nome,reservation.telefone,reservation.destino,date]);
  await assert.rejects(review(reservation,{...voucher,request_id:req(3)}),/retry_conflict/);
  await assert.rejects(review({...reservation,passageiros:9},{...voucher,total_pessoas:9,request_id:req(4)}),/lunch_selection_unverified/);
  await db.exec('reset role; set role anon');
  await assert.rejects(review(),/permission denied/);
  console.log('PASS lunch atomic review: exact replay, changed facts refused, rollback, legacy untouched, privilege check.');
} finally { await db.close(); }
