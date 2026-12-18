const byId = id => document.getElementById(id);
const set = (id,value) => byId(id).textContent = value;
const statuses = { unreleased:'Não liberado', pending:'Aguardando pagamento', paid:'Pagamento aprovado',
  retry:'Tentativa recusada', expired:'Pagamento expirado', blocked:'Pagamento não aprovado' };
let busy = false;
const money = value => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
function element(tag,text,className) {
  const e = document.createElement(tag);
  if(text) e.textContent=text;
  if(className) e.className=className;
  return e;
}
async function api(path,body) {
  const res=await fetch(path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error||'Não deu para concluir.');
  return data;
}
async function show() {
  const {mode,reservations}=await api('/api/reservas');
  byId('login').hidden=true; byId('desk').hidden=false;
  set('mode',mode==='sandbox'?'Conectado ao Mercado Pago em modo de teste.':'Demonstração local com dados fictícios.');
  const list = byId('reservations');
  list.replaceChildren();
  reservations.forEach((r,index)=>{
    const card = element('article',null,'reservation');
    card.append(element('h2','Escuna · Pré-reserva teste '+(index+1)));
    card.append(element('p',(r.booking==='confirmed'?'Reserva confirmada no teste':'Pré-reserva · vaga não garantida')+' · '+money(r.total),'line'));
    card.append(element('p',statuses[r.payment]||r.payment,'line'));
    const controls=element('div',null,'actions');
    const action=(label,code,disabled)=>{
      const button=element('button',label);
      button.disabled=disabled;
      button.addEventListener('click',()=>perform(async()=>api('/api/acao',{id:r.id,action:code})));
      controls.append(button);
    };
    const done=r.booking==='confirmed';
    action(r.checked?'Vaga conferida':'Conferi a vaga','check',done||r.checked||r.payment!=='unreleased');
    action('Liberar pagamento','release',done||!r.checked||r.payment!=='unreleased');
    action('Consultar pagamento','refresh',done||r.payment==='unreleased');
    action('Confirmar reserva','confirm',done||r.payment!=='paid');
    if(r.link && !done && ['pending','retry'].includes(r.payment)){
      const a=element('a','Abrir link de teste','pay'); a.href=r.link; a.target='_blank';a.rel='noopener noreferrer';controls.append(a);
    }
    card.append(controls);
    if(r.pixCode){
      const code=element('textarea');code.readOnly=true;code.value=r.pixCode;code.setAttribute('aria-label','Pix fictício: não pagar');
      card.append(element('p','Código devolvido pelo sandbox. Não escaneie nem pague.'),code);
    }
    list.append(card);
  });
}
async function perform(fn) {
  if(busy)return;
  busy=true;set('feedback','Processando…');
  try { await fn();await show();set('feedback',''); }
  catch(e){set('feedback',e.message);}
  finally {busy=false;}
}
byId('login').addEventListener('submit',e=>{
  e.preventDefault();
  perform(async()=>{await api('/api/login',{key:byId('key').value});byId('key').value='';});
});
byId('create').addEventListener('submit',e=>{
  e.preventDefault(); perform(()=>api('/api/reservas',{method:byId('method').value}));
});
show().catch(()=>{});
