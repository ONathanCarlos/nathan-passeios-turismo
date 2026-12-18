import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createDesk, createProvider, GateError } from './core.mjs';

const files = Object.fromEntries(await Promise.all([
  ['/', 'text/html', 'index.html'], ['/client.js','text/javascript','client.js'], ['/style.css','text/css','style.css']
].map(async ([path,type,file]) => [path,[type+'; charset=utf-8',await readFile(new URL('./'+file,import.meta.url))]])));

export function createApp({desk, key, mode = 'mock'}) {
  if (!key || key.length < 24) throw new Error('Chave local obrigatória.');
  const session = randomUUID();
  const json = (res, code, data) => {
    res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data));
  };
  const isEqual = (a,b) => typeof a === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b));
  async function read(req) {
    let data = '';
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 2048) throw new GateError('Solicitação muito longa.');
    }
    try { return JSON.parse(data || '{}'); } catch { throw new GateError('Solicitação inválida.'); }
  }
  return createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    const host = req.headers.host;
    if (!host || !/^(127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host)) return json(res,403,{error:'Acesso somente local.'});
    const route = req.url;
    const file = req.method === 'GET' && Object.hasOwn(files,route) && files[route];
    if (file) return res.writeHead(200,{'Content-Type':file[0]}).end(file[1]);
    if (req.method === 'POST' && (!req.headers['content-type']?.startsWith('application/json') || req.headers.origin !== 'http://'+host)) {
      return json(res,403,{error:'Origem não autorizada.'});
    }
    try {
      if (req.method === 'POST' && route === '/api/login') {
        const data = await read(req);
        if (!isEqual(data.key,key)) return json(res,401,{error:'Chave local incorreta.'});
        res.setHeader('Set-Cookie','escuna_sandbox='+ session + '; Path=/; HttpOnly; SameSite=Strict');
        return json(res,200,{mode});
      }
      if (!req.headers.cookie?.split(/;\s*/).some(c => isEqual(c,'escuna_sandbox='+session))) {
        return json(res,401,{error:'Abra o ADM de teste primeiro.'});
      }
      if (req.method === 'GET' && route === '/api/reservas') return json(res,200,{mode,reservations:desk.list()});
      if (req.method === 'POST' && route === '/api/reservas') return json(res,201,desk.create((await read(req)).method));
      if (req.method === 'POST' && route === '/api/acao') {
        const {id,action} = await read(req);
        return json(res,200,await desk.act(id,action));
      }
      return json(res,404,{error:'Página não encontrada.'});
    } catch(e) {
      return json(res,e instanceof GateError ? 409 : 502,{error:e instanceof GateError ? e.message : 'Não foi possível consultar o provedor. Tente outra vez sem criar uma segunda reserva.'});
    }
  });
}

if (process.argv[1] && process.argv[1].endsWith('/server.mjs')) {
  if (process.env.NODE_ENV === 'production' || process.env.ONIX_ESCUNA_SANDBOX !== '1') {
    throw new Error('Este servidor só funciona no ambiente explicitamente marcado como sandbox.');
  }
  const provider = await createProvider(process.env.MP_SANDBOX_ACCESS_TOKEN);
  const desk = createDesk(provider);
  createApp({desk,key:process.env.ONIX_PILOT_ADMIN_KEY,mode:'sandbox'})
    .listen(Number(process.env.PORT || 4322),'127.0.0.1',() => console.log('ADM de teste disponível apenas neste computador.'));
}
