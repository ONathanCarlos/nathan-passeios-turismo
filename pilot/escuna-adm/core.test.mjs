import {test} from 'node:test';
import assert from 'node:assert/strict';
import { createDesk, prices, inspect } from './core.mjs';
import { mockProvider } from './mock.mjs';

test('pix exige vaga conferida, consulta nova e confirmação manual',async()=>{
  const p=mockProvider(), d=createDesk(p);
  const r=d.create('pix');
  assert.equal(r.total,prices.pix);
  await assert.rejects(d.act(r.id,'release'),/Confira a vaga/);
  await assert.rejects(d.act(r.id,'confirm'),/Libere o pagamento/);
  await d.act(r.id,'check');
  const a=await d.act(r.id,'release');
  assert.equal(a.booking,'pre');assert.equal(a.payment,'pending');assert.ok(a.pixCode);
  await assert.rejects(d.act(r.id,'release'),/Já existe/);
  await assert.rejects(d.act(r.id,'confirm'),/Confira a aprovação/);
  p.approve('pix',prices.pix);
  const s=await d.act(r.id,'refresh');
  assert.equal(s.payment,'paid');assert.equal(s.booking,'pre');assert.equal(s.pixCode,null);
  assert.equal((await d.act(r.id,'confirm')).booking,'confirmed');
});
test('não confirma cartão com valor menor nem após mudança de status',async()=>{
  const p=mockProvider(),d=createDesk(p),r=d.create('credit');
  await d.act(r.id,'check');const issued=await d.act(r.id,'release');
  assert.ok(issued.link);
  p.approve('credit',7600);
  await assert.rejects(d.act(r.id,'refresh'),/valor esperado/);
  p.approve('credit',7700);
  await d.act(r.id,'refresh');
  p.orders.values().next().value.status='refunded';
  p.orders.values().next().value.transactions.payments=[];
  await assert.rejects(d.act(r.id,'confirm'),/bloqueada/);
  assert.equal(d.list()[0].booking,'pre');
});
test('não aceita meio incorreto e bloqueia concorrência',async()=>{
  const p=mockProvider(),d=createDesk(p),r=d.create('credit');
  await d.act(r.id,'check');
  const results=await Promise.allSettled([d.act(r.id,'release'),d.act(r.id,'release')]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  p.approve('pix',7700);
  await assert.rejects(d.act(r.id,'refresh'),/meio ou valor/);
});
test('falha ao trocar titular ou desviar a referência',()=>{
  const reference='order-123', orderId='ORDTST'+'A'.repeat(26);
  const o={id:orderId,user_id:'123',currency:'BRL',total_amount:'77',external_reference:reference};
  assert.throws(()=>inspect({...o,user_id:'999'},{orderId,reference,total:7700,method:'credit'},'123'),/não confere/);
  assert.throws(()=>inspect({...o,external_reference:'order-other'},{orderId,reference,total:7700,method:'credit'},'123'),/não confere/);
});
test('nenhum método que aceite dinheiro ou débito',()=>{
  const d=createDesk(mockProvider());
  for(const m of ['cash','debit','credit_card',null,{}]) assert.throws(()=>d.create(m),/Escolha Pix ou crédito/);
});
test('tentativa recusada não equivale a aprovação',async()=>{
  const p=mockProvider(),d=createDesk(p),r=d.create('credit');
  await d.act(r.id,'check');await d.act(r.id,'release');
  const o=p.orders.values().next().value;
  o.status='action_required';o.transactions.payments=[{status:'failed',status_detail:'amount_limit_exceeded'}];
  assert.equal((await d.act(r.id,'refresh')).payment,'retry');
  await assert.rejects(d.act(r.id,'confirm'),/Confira a aprovação/);
  assert.equal(d.list()[0].booking,'pre');
});
test('Pix fora do sandbox não pode ser aceito',()=>{
  const orderId='ORD'+'A'.repeat(26), reference='fake';
  const o={id:orderId,user_id:'123',currency:'BRL',total_amount:'50',external_reference:reference, transactions:{payments:[{payment_method:{ticket_url:'https://www.mercadopago.com.br/payments/example'}}]}};
  assert.throws(()=>inspect(o,{orderId,reference,total:5000,method:'pix'},'123'),/sandbox/);
});
