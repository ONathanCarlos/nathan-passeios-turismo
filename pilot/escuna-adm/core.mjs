import { createHash, randomUUID } from 'node:crypto';

export const prices = { pix: 5000, credit: 7700 }; // Valores fictícios, não são preços do catálogo.
export const priorReferences = { pix: "onix-escuna-pix-sandbox-20261218-01", credit: "onix-escuna-sandbox-20261218-01" };
const knownMethods = { pix: "bank_transfer", credit: "credit_card" };
const officialHost = "https://api.mercadopago.com";
export function cents(v) {
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(v));
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2,'0')) : null;
}

export class GateError extends Error {}
const fail = m => { throw new GateError(m); };
const orderId = id => /^ORD(?:TST)?[A-Z0-9]{26}$/.test(id || '');
function providerLink(v) {
  try {
    const u = new URL(v);
    if (u.protocol === 'https:' && u.hostname === 'www.mercadopago.com.br' && !u.username && !u.password && !u.port && /^\/(checkout|sandbox)\//.test(u.pathname)) return u.href;
  } catch {}
  return null;
}

export function inspect(order, r, seller, first = null) {
  if (!orderId(order.id) || order.id !== r.orderId || order.external_reference !== r.reference ||
    String(order.user_id) !== String(seller) || !(order.currency === 'BRL' || (order.currency == null && order.country_code === 'BRA')) ||
    cents(order.total_amount) !== r.total) fail('A ordem não confere com a pré-reserva de teste.');
  const initialMethod = first?.transactions?.payments?.[0]?.payment_method;
  const returnedMethod = order.transactions?.payments?.[0]?.payment_method;
  const sandboxTicket = providerLink(initialMethod?.ticket_url || returnedMethod?.ticket_url);
  if (!order.id.startsWith('ORDTST') && (r.method !== 'pix' || !sandboxTicket || !new URL(sandboxTicket).pathname.startsWith('/sandbox/payments/'))) {
    fail('A ordem não foi identificada como sandbox.');
  }
  const payments = order.transactions?.payments ?? [];
  const finals = payments.filter(p => ['processed','approved'].includes(p.status) && p.status_detail === 'accredited');
  let status;
  if (order.status === 'processed') {
    const p = finals[0];
    if (finals.length !== 1 || p.payment_method?.type !== knownMethods[r.method] ||
        (r.method === 'pix' && p.payment_method?.id !== 'pix') ||
        cents(p.paid_amount ?? p.amount) !== r.total ||
        (order.total_paid_amount != null && cents(order.total_paid_amount) !== r.total)) {
      fail('Pagamento não confere com o meio ou valor esperado.');
    }
    status = 'paid';
  } else if (finals.length) fail('A ordem e o pagamento não concordam.');
  else if (['expired','failed','canceled','cancelled','refunded','charged_back'].includes(order.status)) status = order.status === 'expired' ? 'expired' : 'blocked';
  else if (payments.some(p => ['failed','rejected'].includes(p.status))) status = 'retry';
  else status = 'pending';
  return { status, link: r.method === 'credit' ? providerLink(first?.checkout_url || order.checkout_url) : null,
    pixCode: r.method === 'pix' && status === 'pending' && typeof (initialMethod?.qr_code || returnedMethod?.qr_code) === 'string' ?
      (initialMethod?.qr_code || returnedMethod.qr_code).slice(0,1000) : null };
}

export async function createProvider(token) {
  if (!/^[A-Za-z0-9_-]{24,400}$/.test(token || '')) fail('Credencial de teste não configurada.');
  async function call(url, payload, key) {
    const response = await fetch(url, {
      method: payload ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json',
        ...(payload ? { 'Content-Type':'application/json', 'X-Idempotency-Key':key } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!response.ok) fail('Mercado Pago respondeu HTTP ' + response.status + '.');
    return response.json();
  }
  const profile = await call('https://api.mercadolibre.com/users/me');
  if (!profile?.tags?.includes('test_user') || profile.site_id !== 'MLB' || !/^\d+$/.test(String(profile.id))) {
    fail('Conta brasileira de teste não confirmada. Nenhuma ordem foi enviada.');
  }
  const seller = String(profile.id);
  return {
    seller,
    async create(r) {
      const amount = (r.total / 100).toFixed(2);
      const payer = { email: "test_payer@example.com" };
      const common = { type: "online", total_amount: amount, external_reference: r.reference, payer };
      const payload = r.method === 'pix' ? { ...common, processing_mode: "automatic", payer: { ...payer, first_name: "APRO" },
        transactions: { payments: [{ amount, payment_method: { id: "pix", type: "bank_transfer" } }] } }
        : { ...common, processing_mode: "manual", items: [{ title: "Escuna - TESTE sem reserva real", unit_price: amount, quantity: 1 }],
          config: { payment_method: { max_installments: 1, not_allowed_types: ["ticket"] } } };
      return call(officialHost + '/v1/orders', payload, r.idempotencyKey);
    },
    async read(id) {
      if (!orderId(id)) fail('Ordem de teste inválida.');
      return call(officialHost + '/v1/orders/' + id);
    },
    async find(reference, creationDate) {
      if (!Object.values(priorReferences).includes(reference)) fail('Referência de ensaio inválida.');
      const from = new Date(creationDate + 'T00:00:00Z');
      const to = new Date(from.getTime() + 86400000);
      const query = new URLSearchParams({ external_reference: reference, begin_date: from.toISOString(), end_date: to.toISOString(), limit: '10' });
      const result = await call(officialHost + '/v1/orders?' + query);
      const matches = (result.data ?? []).filter(o => o.external_reference === reference && orderId(o.id));
      if (matches.length !== 1) fail('Não foi localizada uma única ordem histórica de teste.');
      return this.read(matches[0].id);
    }
  };
}

export function createDesk(provider, context = {}) {
  const records = new Map();
  const busy = new Set();
  const replay = context.replay === true;
  const date = context.date || '2026-12-18';
  const testRun = /^[a-z0-9-]{1,14}$/.test(context.testRun || '') ? context.testRun : null;
  function create(method) {
    if (!(method === 'pix' || method === 'credit')) fail('Escolha Pix ou crédito.');
    if (records.size >= 12) fail('Limite deste ensaio atingido.');
    const id = randomUUID();
    if (testRun && Array.from(records.values()).some(r => r.method === method)) fail('O ensaio permite uma emissão por método.');
    const reference = replay ? priorReferences[method] : testRun ? 'onix-adm-emissao-' + testRun + '-' + method : 'onix-adm-test-' + id;
    const key = testRun ? createHash('sha256').update(reference).digest('hex').slice(0,48) : randomUUID();
    const r = { id, method, total: prices[method], checked: false, booking: 'pre', payment: 'unreleased',
      reference, idempotencyKey: key };
    records.set(id, r);
    return view(r);
  }
  function view(r) {
    const { id, method, total, checked, booking, payment, link, pixCode } = r;
    return { id, method, total, checked, booking, payment, link: link || null, pixCode: pixCode || null };
  }
  async function act(id, action) {
    const r = records.get(id);
    if (!r) fail('Pré-reserva de teste não encontrada.');
    if (busy.has(id)) fail('Já existe uma ação para esta pré-reserva.');
    if (r.booking === 'confirmed') fail('Pré-reserva já confirmada.');
    busy.add(id);
    try {
      if (action === 'check') {
        if (r.payment !== 'unreleased') fail('Pagamento já liberado.');
        r.checked = true; // Atestação manual, não consulta o inventário real.
      } else if (action === 'release') {
        if (!r.checked) fail('Confira a vaga antes de liberar o pagamento.');
        if (r.orderId && r.payment !== 'unreleased') fail('Já existe uma ordem. Consulte seu status.');
        // Em caso de resposta incerta, a nova tentativa mantém a mesma chave.
        const order = replay ? await provider.find(r.reference, date) : await provider.create(r);
        const candidate = { ...r, orderId: order.id };
        const verified = inspect(order, candidate, provider.seller, order);
        r.orderId = order.id;
        const pm = order.transactions?.payments?.[0]?.payment_method;
        // Guarda somente os campos necessários para consultar esta ordem.
        r.first = { checkout_url: verified.link, transactions: { payments: [{ payment_method: { ticket_url: pm?.ticket_url } }] } };
        // A aprovação nunca muda a reserva sozinha. A demonstração também exige uma consulta nova.
        r.payment = verified.status === 'paid' ? 'pending' : verified.status;
        r.link = replay ? null : verified.link;
        r.pixCode = replay ? null : verified.pixCode;
      } else if (action === 'refresh' || action === 'confirm') {
        if (!r.orderId) fail('Libere o pagamento primeiro.');
        if (action === 'confirm' && r.payment !== 'paid') fail('Confira a aprovação do pagamento primeiro.');
        const result = inspect(await provider.read(r.orderId), r, provider.seller, r.first);
        r.payment = result.status;
        if (r.payment !== 'pending') r.pixCode = null;
        else if (!replay && result.pixCode) r.pixCode = result.pixCode;
        if (action === 'confirm') {
          if (r.payment !== 'paid') fail('A confirmação está bloqueada: o pagamento não está aprovado.');
          r.booking = 'confirmed';
        }
      } else fail('Ação desconhecida.');
      return view(r);
    } finally { busy.delete(id); }
  }
  return { create, act, list: () => [...records.values()].map(view) };
}
