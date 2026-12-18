# Checkout de teste da escuna

Esta branch é aditiva e não deve ser mesclada, publicada ou apontada para o projeto
Supabase de produção. O fluxo atual de reservas por WhatsApp não foi alterado.
A tela de teste só existe no servidor Vite de desenvolvimento quando
`VITE_ONIX_TEST_CHECKOUT=1`. Use dados fictícios.

## Ambiente isolado

1. Aponte as variáveis **públicas** já usadas por Vite para um Supabase local ou
   projeto exclusivamente de teste. Não copie a chave de produção. Aplique as
   migrations só no banco isolado (inclusive a nova migration de checkout).
2. Para a Edge Function `onix-test-checkout`, configure
   `ONIX_TEST_CHECKOUT_ENABLE=isolated`, `ONIX_TEST_CHECKOUT_MODE=mock`
   e `ONIX_TEST_CHECKOUT_ORIGIN` com a origem exata do Vite, por exemplo
   `http://127.0.0.1:5173`. Configure `ONIX_TEST_CHECKOUT_DB_ORIGIN`
   com a origem exata do Supabase de teste. A função também bloqueia a
   referência conhecida de produção. O ADM usa a autenticação já existente
   (`admin-auth`) com a senha e chave do próprio projeto de teste.
3. Rode `npm run dev` e visite `/passeios/escuna/pagamento-teste`.
   Os dias de amanhã até 90 dias à frente (data de Búzios) começam com
   **50 vagas de teste**, tarifa Pix fictícia de R$ 70 e sem taxa de píer.
   Não representa a disponibilidade ou tarifa da operadora.
4. Escolha data, número de pessoas e meio de pagamento. A tela consulta o
   saldo atual e bloqueia grupos maiores que o saldo. Ao avançar, o servidor
   confere em transação a quantidade, o preço e o dia, retém as vagas e prepara
   a ordem automaticamente. Não há aprovação do ADM no fluxo do cliente.
   No modo mock, o ADM só simula o resultado do provedor para o teste.
   Na tela concluída, o cliente baixa o PDF marcado TESTE ou abre o WhatsApp;
   o ADM também pode abrir a conversa com o cliente, sem enviar automaticamente.
   Em `/admin/pagamentos-teste`, o painel mostra separadamente vagas livres,
   retidas/em revisão e confirmadas. Informe as **vagas livres para venda**
   exatamente como recebidas do parceiro (inclusive zero); pagamentos e
   retenções existentes não são apagados nem subtraídos do número novamente.
5. Em modo `sandbox`, use apenas `MP_TEST_ACCESS_TOKEN` e
   `MP_TEST_WEBHOOK_SECRET` do sandbox, num ambiente HTTPS isolado.
   A função confirma o vendedor de teste brasileiro e verifica a ordem no
   Mercado Pago antes de concluir. Não existe configuração de produção nesta
   implementação. Crédito fica bloqueado a menos que
   `ONIX_TEST_CREDIT_VERIFIED=yes`; a lista de métodos testada na API não
   substitui conferir o checkout renderizado. Configure o webhook de Orders
   para este endpoint de teste. Não faça Pix em app bancário.
6. Use o link privado para retomar em outro dispositivo; o token fica no
   fragmento, é retirado da URL ao carregar e só o hash é salvo no servidor.
   O cartão navega na mesma aba para preservar essa sessão no retorno. Os parâmetros
   de retorno são descartados e não decidem aprovação. Após liberar, o navegador
   consulta o status salvo a cada cinco segundos. Enquanto pendente, solicita uma
   nova validação ao provedor a cada 30 s, limitada atomicamente pelo banco a
   uma tentativa por reserva a cada 30 s. Webhooks assinados não usam esse limite.

## Portões deliberados

- Na confirmação, eventos de Android e e-mail entram na fila na mesma transação.
  O [worker de teste](onix-test-paid-delivery.md) está separado e exige
  habilitação explícita, agendamento isolado e credenciais de teste. Nada
  foi habilitado em produção; os eventos não presumem envio concluído.
- Capacidade, tarifa, regras de píer e inventário são **fixtures administradas
  no teste**. Não consomem reservas reais; cupons, adaptações dos vouchers
  oficiais, sincronização com comercial e política de retenção exigem
  revisão antes de produção.
- Uma retenção diminui o saldo uma vez. Se o provedor comprovar cancelamento ou
  expiração terminal antes da confirmação, as vagas voltam uma única vez
  no mesmo lote de saldo. Se o ADM já informou um novo saldo, uma retenção
  antiga não aumenta a quantidade nova sozinha; confirme com o parceiro.
  O cronômetro local pode ocultar o QR/link, mas não devolve vaga. Uma
  aprovação tardia ou estorno informado pelo provedor exige revisão, sem
  confirmação nova, reembolso automático ou abertura automática de vagas.
  O ADM faz qualquer reembolso diretamente no Mercado Pago, por conta própria.
- Antes de qualquer lançamento: teste DB/concorrência e cancelamentos num
  Supabase separado; valide webhooks, Pix e checkout exclusivo de crédito de
  ponta a ponta sem dinheiro real; vincule inventário e preço oficiais,
  dados/política de privacidade, vouchers, avisos e Resend. Adicione controle
  antiabuso (limites por sessão/identidade e monitoramento de retenções) e um
  conciliador de ordens abandonadas independente da aba e dos webhooks. Não
  prometa devolução no instante do vencimento local. Obtenha aprovação
  explícita para publicação. As fixtures não são reserva nem pagamento real.
