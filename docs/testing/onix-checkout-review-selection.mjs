// Fixture-only SQL test; no network/API/gateway calls. Run from repo root
// with ONIX_E2E_DEPS pointing to installed @electric-sql/pglite@0.3.15.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const deps = process.env.ONIX_E2E_DEPS;
assert.ok(deps, "Set ONIX_E2E_DEPS to isolated test dependency directory");
const require = createRequire(path.join(deps, 'package.json'));
const { PGlite } = await import(pathToFileURL(require.resolve('@electric-sql/pglite')));
const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.reservas(id uuid primary key default gen_random_uuid(),
      nome text,telefone text,email text,destino text,data_viagem date,passageiros integer,
      cupom_aplicado text,valor_original numeric,valor_com_desconto numeric,status text);
    create table public.pacotes(key text primary key,ativo boolean,tour_keys text[]);
    create table public.modais(key text primary key,ativo boolean);
    grant select,insert on public.reservas to service_role;
    grant select on public.pacotes,public.modais to service_role;
    insert into public.pacotes values('escuna-buggy',true,array['escuna','buggy']),
      ('inativo',false,array['escuna','buggy']);
    insert into public.modais values('qr10',true),('qr20',false);
  `);
  for (const filename of [
    'supabase/migrations/20261104120000_add_secure_reservation_vouchers.sql',
    'supabase/migrations/20261110003000_add_booking_terms_acceptance.sql',
    'docs/testing/onix-checkout-review-selection.sql',
    'docs/testing/onix-checkout-atomic-review.sql',
  ]) await db.exec(await readFile(filename,'utf8'));

  const iso='2099-08-20';
  const key=n=>'72111111-1111-4111-8111-'+String(n).padStart(12,'0');
  const proof='a'.repeat(64);
  const bind=(fixture,choice,proofHash=proof)=>db.query(
    'select public.onix_insert_checkout_review_selection($1,$2,$3,$4::jsonb) as selection',
    [fixture.issuance,fixture.request,proofHash,JSON.stringify(choice)]);
  const seed=async(n,keys,{issued=false,coupon=null,withTerms=true}={})=>{
    const reservation=key(n), issuance=key(n+100), request=key(n+200);
    await db.query("insert into public.reservas(id,data_viagem,passageiros,cupom_aplicado,status) values ($1,$2,2,$3,'pendente')",
      [reservation,iso,coupon]);
    await db.query(`insert into public.reserva_voucher_emissoes(id,reserva_id,request_id,request_proof_hash,request_expires_at,
      idioma,total_pessoas,status,codigo_reserva,codigo_numero)
      values ($1,$2,$3,$4,now()+interval '1 hour','pt',3,$5,$6,$7)`,[issuance,reservation,request,proof,
      issued?'issued':'pending',issued?'ONX-TEST-'+n:null,issued?n:null]);
    if(withTerms) await db.query(`insert into public.booking_terms_acceptances(reserva_id,request_id,version,tour_keys,language,context)
      values($1,$2,'fixture',$3::jsonb,'pt','reservation')`,[reservation,key(n+300),JSON.stringify(keys)]);
    return {reservation,issuance,request};
  };
  await db.query("insert into public.booking_terms_versions(version,content,content_sha256) values ('fixture','fixture',$1)",[proof]);
  const packet={version:1,date:iso,tourKeys:['escuna','buggy'],adults:2,childAges:[6],packageKey:'escuna-buggy',qrKey:null,method:'credit'};
  const single={...packet,tourKeys:['escuna'],packageKey:null,qrKey:'qr10',method:'pix'};
  const c1=await seed(1,packet.tourKeys), c2=await seed(2,single.tourKeys);
  const c3=await seed(3,single.tourKeys,{issued:true}),c4=await seed(4,single.tourKeys,{withTerms:false});
  const c5=await seed(5,single.tourKeys,{coupon:'ADM5'}),c6=await seed(6,packet.tourKeys);
  const c7=await seed(7,['almoco'],{withTerms:false});
  const c8=await seed(8,['lancha-privada']);
  await db.exec('set role service_role');
  assert.deepEqual((await bind(c1,packet)).rows[0].selection,packet);
  assert.deepEqual((await bind(c1,packet)).rows[0].selection,packet);
  await assert.rejects(bind(c1,{...packet,childAges:[5]}),/review_selection_conflict/);
  await assert.rejects(bind(c1,packet,'b'.repeat(64)),/selection_unverified/);
  await assert.rejects(bind(c2,{...single,qrKey:'qr20'}),/selection_unverified/);
  assert.deepEqual((await bind(c2,single)).rows[0].selection,single);
  await assert.rejects(bind(c3,single),/review_selection_missing/);
  await assert.rejects(bind(c4,single),/terms_unverified/);
  await assert.rejects(bind(c5,single),/selection_unverified/);
  await assert.rejects(bind(c6,{...packet,packageKey:'inativo'}),/selection_unverified/);
  await assert.rejects(bind(c6,{...packet,tourKeys:['buggy','escuna']}),/selection_unverified/);
  await assert.rejects(bind(c6,{...packet,customerEmail:'hidden@test.invalid'}),/selection_unverified/);
  await assert.rejects(bind(c6,{...packet,adults:1}),/selection_unverified/);
  await assert.rejects(bind(c6,{...packet,childAges:[]}),/selection_unverified/);
  await assert.rejects(bind(c6,{...packet,childAges:[18]}),/selection_unverified/);
  await assert.rejects(bind(c6,{...packet,date:'2099-08-21'}),/selection_unverified/);
  await assert.rejects(bind(c8,{...single,tourKeys:['lancha-privada'],qrKey:null}),/selection_unverified/);
  const lunch={...single,tourKeys:['almoco'],qrKey:null};
  assert.deepEqual((await bind(c7,lunch)).rows[0].selection,lunch);
  await db.query("update public.reserva_voucher_emissoes set status='issued',codigo_reserva='ONX-SYNTHETIC-1',codigo_numero=100 where id=$1",[c1.issuance]);
  assert.deepEqual((await bind(c1,packet)).rows[0].selection,packet);
  await assert.rejects(bind(c1,{...packet,method:'pix'}),/review_selection_conflict/);
  // Existing callers can still save and issue an ordinary WhatsApp voucher.
  const legacy = await db.query("select public.create_reserva_with_terms($1::jsonb,$2::jsonb,$3::jsonb) as id",[
    JSON.stringify({nome:"Somente teste",telefone:"5500000000000",destino:"Escuna fictícia",data_viagem:iso,passageiros:2}),
    JSON.stringify({version:"fixture",request_id:key(910),tour_keys:["escuna"],language:"pt"}),
    JSON.stringify({request_id:key(911),proof_hash:proof,idioma:"pt",total_pessoas:2}),
  ]);
  const legacyIssue = await db.query(`select public.issue_reserva_vouchers($1,$2,$3,$4,'pt',2,$5::jsonb) as voucher`,[
    legacy.rows[0].id,key(911),proof,"c".repeat(64),JSON.stringify([
      {tour_key:"escuna",nome_snapshot:"Escuna fictícia",horario_snapshot:"A confirmar",data_viagem:iso},
    ]),
  ]);
  assert.match(legacyIssue.rows[0].voucher.reservation_code,/^ONX-/);
  assert.equal((await db.query('select count(*)::int as total from public.onix_checkout_review_selections')).rows[0].total,3);
  await assert.rejects(db.query("update public.onix_checkout_review_selections set selection='{}'"),/permission denied/);
  await assert.rejects(db.query('delete from public.onix_checkout_review_selections'),/permission denied/);
  const inputReservation={nome:"Reserva fictícia",telefone:"5500000000000",destino:"Pacote fictício",
    data_viagem:iso,passageiros:2,valor_original:150,valor_com_desconto:165};
  const inputTerms={accepted:true,version:"fixture",request_id:key(920),tour_keys:packet.tourKeys,
    language:"pt",package_key:packet.packageKey};
  const inputVoucher={request_id:key(921),proof_hash:proof,idioma:"pt",total_pessoas:3};
  const makeAtomic=(choice,opts={})=>db.query("select public.onix_create_review_with_terms_v1($1::jsonb,$2::jsonb,$3::jsonb,$4::jsonb) as reservation_id",[
    JSON.stringify(opts.reservation??inputReservation),JSON.stringify(opts.terms??inputTerms),
    JSON.stringify(opts.voucher??inputVoucher),JSON.stringify(choice),
  ]);
  const counts=async()=> (await db.query(`select
    (select count(*)::int from public.reservas) as reservations,
    (select count(*)::int from public.reserva_voucher_emissoes) as issues,
    (select count(*)::int from public.booking_terms_acceptances) as terms,
    (select count(*)::int from public.onix_checkout_review_selections) as snapshots`)).rows[0];
  const initial=await counts();
  // Failure originates in the snapshot RPC after terms and reservation writes.
  await assert.rejects(makeAtomic({...packet,childAges:[18]}),/selection_unverified/);
  assert.deepEqual(await counts(),initial);
  await assert.rejects(makeAtomic(packet,{terms:{...inputTerms,version:'unknown'}}),/terms_version_invalid/);
  assert.deepEqual(await counts(),initial);
  await assert.rejects(makeAtomic({...packet,packageKey:'inativo'},{terms:{...inputTerms,package_key:'inativo'}}),/selection_unverified/);
  assert.deepEqual(await counts(),initial);
  await assert.rejects(makeAtomic(packet,{terms:{...inputTerms,package_key:'inativo'}}),/selection_unverified/);
  assert.deepEqual(await counts(),initial);
  const saved=await makeAtomic(packet);
  const newCounts=Object.fromEntries(Object.entries(initial).map(([k,v])=>[k,v+1]));
  assert.deepEqual(await counts(),newCounts);
  const replay=await makeAtomic(packet,{terms:{...inputTerms,payload_hash:"caller-supplied-ignored"}});
  assert.deepEqual(replay.rows,saved.rows);
  assert.deepEqual(await counts(),newCounts);
  await assert.rejects(makeAtomic({...packet,childAges:[7]}),/review_selection_conflict/);
  await assert.rejects(makeAtomic(packet,{voucher:{...inputVoucher,proof_hash:"d".repeat(64)}}),/review_selection_conflict/);
  await assert.rejects(makeAtomic(packet,{terms:{...inputTerms,request_id:key(922)}}),/duplicate key/);
  assert.deepEqual(await counts(),newCounts);
  await assert.rejects(makeAtomic(packet,{
    terms:{...inputTerms,request_id:key(910)},voucher:{...inputVoucher,request_id:key(911)}
  }),/review_selection_conflict/);
  assert.deepEqual(await counts(),newCounts);
  const atomicIssue=(await db.query("select id from public.reserva_voucher_emissoes where reserva_id=$1",
    [saved.rows[0].reservation_id])).rows[0].id;
  await db.query("update public.reserva_voucher_emissoes set status='issued',codigo_reserva='ONX-ATOMIC-SYNTHETIC',codigo_numero=901 where id=$1",[atomicIssue]);
  assert.deepEqual((await makeAtomic(packet)).rows,saved.rows);
  assert.deepEqual(await counts(),newCounts);
  for(const role of ['anon','authenticated']){
    await db.exec('reset role; set role '+role);
    await assert.rejects(db.query('select * from public.onix_checkout_review_selections'),/permission denied/);
    await assert.rejects(bind(c1,packet),/permission denied/);
    await assert.rejects(makeAtomic(packet),/permission denied/);
  }
  console.log('PASS quote snapshot: immutable replay, exact package/party/date, late initial snapshot rejected, no role exposure, legacy untouched');
  console.log('PASS atomic non-lunch review: rollback on invalid snapshot/terms, exact replay, no legacy rewrite or duplicate reservation');
} finally { await db.close(); }
