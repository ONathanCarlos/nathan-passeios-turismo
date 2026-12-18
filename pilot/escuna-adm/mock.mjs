import { createDesk } from './core.mjs';
import { createApp } from './server.mjs';
export function mockProvider() {
  const orders = new Map();
  const id = 'ORDTST' + 'A'.repeat(26);
  return {
    seller: '123',
    orders,
    async create(r) {
      const n = (r.total/100).toFixed(2);
      const order = {id,user_id:'123',currency:'BRL',external_reference:r.reference,total_amount:n,status:'created',
        checkout_url:r.method==='credit'?'https://www.mercadopago.com.br/checkout/test':null,
        transactions:{payments:r.method==='pix'?[{amount:n,status:'action_required',payment_method:{id:'pix',type:'bank_transfer',qr_code:'SANDBOX-SIMULADO-NAO-PAGAR'}}]:[]}};
      orders.set(id,order);
      return structuredClone(order);
    },
    async read(id) { return structuredClone(orders.get(id)); },
    approve(method,total) {
      const o=orders.get(id);
      const n=(total/100).toFixed(2);
      o.status='processed';
      o.total_paid_amount=n;
      o.transactions={payments:[{status:'processed',status_detail:'accredited',amount:n,paid_amount:n,
        payment_method:method==='pix'?{id:'pix',type:'bank_transfer'}:{id:'master',type:'credit_card'}}]};
    }
  };
}
if (process.argv[1]?.endsWith('/mock.mjs')) {
  const p=mockProvider();
  // Apenas para navegação com dados simulados. Nenhuma chamada externa.
  const srv=createApp({desk:createDesk(p),key:process.env.ONIX_DEMO_KEY,mode:'mock'});
  srv.listen(Number(process.env.PORT || 4322),'127.0.0.1');
}
