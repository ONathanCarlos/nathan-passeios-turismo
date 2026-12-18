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
