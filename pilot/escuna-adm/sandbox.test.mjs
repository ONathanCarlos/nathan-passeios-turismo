import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createDesk,createProvider} from './core.mjs';
import {createApp} from './server.mjs';

test('ADM de teste confirma Pix e crédito com evidências do Mercado Pago', {timeout:90_000}, async ()=>{
  // Apenas consultas GET às duas ordens de sandbox validadas antes. Nenhuma nova ordem.
  const provider=await createProvider(process.env.MP_SANDBOX_ACCESS_TOKEN);
  const desk=createDesk(provider,{replay:true});
  const key=randomUUID();
  const app=createApp({desk,key,mode:'sandbox'});
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  let cookie;
  async function call(path,data,expected){
    const result=await fetch(origin+path,{method:data?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});
    const output=await result.json();
    assert.equal(result.status,expected,output.error);
    if(path==='/api/login')cookie=result.headers.get('set-cookie').split(';')[0];
    return output;
  }
  try {
    await call('/api/reservas',null,401);
    await call('/api/login',{key},200);
    for(const method of ['pix','credit']){
      const {id}=await call('/api/reservas',{method},201);
      const action=(action,expected=200)=>call('/api/acao',{id,action},expected);
      await action('release',409);
      await action('check');const released=await action('release');
      assert.equal(released.payment,'pending');assert.equal(released.booking,'pre');
      await action('confirm',409);
      const paid=await action('refresh');
      assert.equal(paid.payment,'paid');assert.equal(paid.booking,'pre');
      const confirmed=await action('confirm');
      assert.equal(confirmed.booking,'confirmed');
      console.log('ADM_SANDBOX_'+method.toUpperCase()+'=verificado');
    }
  } finally { await new Promise(resolve=>app.close(resolve)); }
});

test('ADM emite novo Pix de teste e novo link de cartão de teste', {timeout:90_000, skip:process.env.ONIX_FRESH_FIXTURES!=='1'}, async ()=>{
  const provider=await createProvider(process.env.MP_SANDBOX_ACCESS_TOKEN);
  const desk=createDesk(provider,{testRun:'escuna-piloto1'});
  const card=desk.create('credit');
  await desk.act(card.id,'check');
  const cardIssue=await desk.act(card.id,'release');
  assert.equal(cardIssue.booking,'pre');
  assert.equal(cardIssue.payment,'pending');
  assert.ok(cardIssue.link,'Checkout Pro não retornou link reconhecido.');
  await assert.rejects(desk.act(card.id,'confirm'),/Confira a aprovação/);
  console.log('ADM_EMISSAO_CREDIT=link_de_teste_emitido');
  const pix=desk.create('pix');
  await desk.act(pix.id,'check');
  const pixIssue=await desk.act(pix.id,'release');
  assert.equal(pixIssue.booking,'pre');
  assert.ok(pixIssue.pixCode,'O Pix de teste não retornou um código.');
  console.log('ADM_EMISSAO_PIX=codigo_de_teste_emitido');
  await assert.rejects(desk.act(pix.id,'confirm'),/Confira a aprovação/);
  let state;
  for(let i=0;i<12;i++){
    state=await desk.act(pix.id,'refresh');
    if(state.payment==='paid')break;
    await new Promise(resolve=>setTimeout(resolve,2500));
  }
  assert.equal(state.payment,'paid');
  assert.equal(state.booking,'pre');
  assert.equal((await desk.act(pix.id,'confirm')).booking,'confirmed');
  console.log('ADM_EMISSAO_PIX=aprovado_e_confirmado_no_teste');
});
