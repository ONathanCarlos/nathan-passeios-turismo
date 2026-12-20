# Checkout Ônix: etapa de integração, não publicar

A página intermediária deve reutilizar a reserva já salva e seu voucher, sem trocar identidade ou criar uma segunda reserva. A pré-reserva pelo WhatsApp segue disponível; a lancha (inclusive como item de pacote) não entra no checkout. Não enviar WhatsApp automaticamente.

- **Vagas**: registrar por passeio, data e horário de Brasília. Horário sem cadastro não pode cobrar. Saldo é absoluto, líquido de compromissos anteriores; não confundir com capacidade total da embarcação. As retenções precisam concorrer também com a confirmação manual. Cada componente limitado de um pacote precisa de um horário e saldo, e horários do mesmo pacote não podem se sobrepor. Almoço sem limite de vagas, mas exige preço publicado; passeios só de WhatsApp ainda precisam de formulário estruturado para cobrar online.
- **Preço**: ler tarifa ativa, cupom/campanha válidos e regras de cada produto no servidor. O valor exibido no navegador é apenas confirmação de intenção, nunca insumo de cobrança. bloquear diferenças até nova revisão. Manter ajustes de Pix/cartão e as taxas fora do desconto/ajuste.
- **Confirmação**: não usar página de retorno, query string, exibição do QR ou clique de WhatsApp como prova de pagamento. Receber webhook assinado e consultar ordem com o provedor; uma tarefa independente da aba consulta ordens não conciliadas. Vincular moeda, vendedor, referência, valor e método. Não reofertar cobrança enquanto houver uma ordem indeterminada. Tratar aprovação tardia, estorno e divergência como revisão manual, sem estorno automático.
- **Reserva e voucher**: usar o mesmo código/link, mostrar status de pagamento apenas vindo do servidor. Após aprovado, preservar a foto principal do ADM e habilitar voucher para baixar e CTA de WhatsApp com confirmação. Arquivos já baixados não se atualizam.
- **Avisos**: saída transacional e deduplicada para push do ADM e e-mail, com tentativas registradas; nenhuma entrega bloqueia o download. Ativar Resend só após remetente autorizado e teste privado.
- **Portões de lançamento**: separar compras de teste e produção; validar assinatura/webhook, cobrança repetida/concomitante, aprovado/pendente/recusado/expirado/estornado, fechamento de aba, reinício e eventual inconsistência. Conferir Pix e crédito exclusivos e mobile/desktop, com cada passeio, pacote, calendário/cupom/taxa e voucher. Enquanto isso, não publicar nem criar cobrança real. Chaves apenas no cofre do servidor.

## Evidências deste rascunho

- Suite completa: 201 testes, 46 arquivos. Corrigidos os cenários de teste
  desatualizados sobre a disponibilidade, taxas de Arraial e rótulo de WhatsApp.
- Chromium fictício em 390 e 1280 px: Pix/cópia, cartão, retorno sem confiar
  no parâmetro do navegador, voucher/WhatsApp após confirmação e vaga insuficiente.
- PostgreSQL descartável: retenção atômica por pacote, excesso de passageiros,
  reenvio, edição concorrente do saldo, cancelamento, revisão e permissões.
- [Mercado Pago sandbox](https://github.com/ONathanCarlos/nathan-passeios-turismo/actions/runs/50404817804):
  o adaptador deste rascunho recebeu QR e Pix copia e cola e verificou a aprovação
  por consulta separada; gerou link do cartão e o manteve pendente. Nenhum cartão
  ou dinheiro real utilizado neste teste do adaptador.

## Ligação em ambiente separado

Usar apenas dados fictícios e credenciais de teste. As flags do ADM
`VITE_ONIX_CHECKOUT_STAGING=1` e `ONIX_CHECKOUT_SLOTS_ENABLE=1` ficam desligadas
em produção. O servidor de testes exige `ONIX_CHECKOUT_ENABLE=sandbox-only`,
origens exatas `ONIX_CHECKOUT_STAGING_ORIGIN` e `ONIX_CHECKOUT_STAGING_DB`, e bloqueia
o domínio e banco públicos conhecidos. `ONIX_CHECKOUT_VOUCHER_STATUS=1`
depende da migration aplicada no ambiente separado. Credenciais de sandbox e de
webhook pertencem ao cofre do servidor, nunca ao navegador ou ao chat.

Antes de liberar em produção ainda falta ligar e testar numa só execução:
catálogo e agenda de horários, concorrência com reservas manuais, emissão de
Pix/crédito, webhook e varredura de ordens, atualização do voucher e avisos. O
estoque diário anterior não substitui o estoque por horário e não deve ser
somado a ele. Cobrança só com formato de preço verificado, inclusive para
passeios que hoje só abrem WhatsApp. O recurso não autoriza cobrança nem o
envio de e-mail por conta própria. Pagamentos indiretos e a Lancha não mudam.

## Saldo único no rascunho

A confirmação manual no ADM de teste exige escolher o horário. Checkout e
confirmação manual debitam a mesma linha de saldo, em transações; uma mesma
solicitação não é confirmada pelos dois caminhos. Os testes descartáveis
cobrem manual primeiro, checkout primeiro, repetição e reversão. Ainda é
necessário validar o encaixe com as rotinas legadas no ambiente integrado e
conferir o saldo inicial com o parceiro. Produção permanece desligada.

## Validação integrada de aprovação e fila

`docs/testing/onix-checkout-integration.mjs` executa o código das Edge Functions
sobre PostgreSQL descartável com dados fictícios e serviços interceptados.
Verifica emissão, notificação assinada, consulta independente, confirmação
fora da aba do cliente, bloqueio de valor divergente, reenvio sem duplicar
vagas/eventos e o mesmo voucher privado mudando de status. A fila de avisos
tem reserva por trabalhador, retomada e uma chave estável por evento. O
despachante Android de homologação, atrás do modo de teste e de um segredo
apenas de servidor, e o service worker foram exercitados com um transporte
FCM interceptado. Nenhuma notificação chegou a aparelho real e nenhum
e-mail ou WhatsApp foi enviado. O despacho requer cadastro isolado de teste
e `ONIX_CHECKOUT_STAGING_ANDROID=isolated-enrollment`; não lê dados do cliente.

Para ativação ainda faltam o ambiente real, o adaptador produtivo protegido
por chave de ativação, o agendador independente do navegador, o teste real de recebimento no aparelho com o transporte
Android ligado à fila e, se incluído no lançamento,
o remetente Resend e seu teste privado. As credenciais devem permanecer no
cofre do servidor, nunca no projeto frontend nem no chat.

### Horários e check-in
- O voucher privado e o WhatsApp pago usam a saída selecionada, em horário
  de Búzios, vinculada à retenção da compra. A escolha não altera a imagem do
  passeio, que continua vindo do catálogo.
- Antes de liberar saídas reais, cadastrar e verificar separadamente a hora
  de saída, o ponto de encontro e o prazo de check-in de cada operação. Não
  assumir que 11h20 (Cabine 03) vale para todos os horários. O buffer de
  35 minutos anterior à saída não substitui o prazo operacional: o checkout
  também precisa validar esse prazo, quando mais cedo. Não publicar a partir
  de horários de demonstração.

### Pré-requisitos do despacho em ambiente separado
- O endereço informado no checkout é vinculado à ordem no mesmo commit
  do bloqueio das vagas, em tabela restrita ao servidor. Não aparece no
  voucher, no retorno do checkout ou no push. Não há envio pelo Resend.
  Antes de habilitar o envio, definir a retenção dos endereços e usar apenas
  um remetente verificado e teste privado com destinatário autorizado.
- A emissão existente guarda apenas o hash do link privado do navegador.
  O despachante de e-mail precisa emitir outro acesso revogável para a mesma
  emissão, sem guardar/expor o token do navegador e sem trocar o código
  da reserva. Não completar o evento de e-mail antes do aceite do provedor;
  usar a mesma chave de idempotência nas tentativas e testar a entrega.
- O job deve invocar o reconciliador autenticado fora do navegador, com
  credencial própria guardada no cofre, inicialmente só em ambiente isolado.
  Uma execução manual em teste integrado não comprova que há job hospedado.
  Conferir logs e capacidade sob carga; testar com webhook retido, aba
  fechada e alerta recebido em aparelho real antes de abrir cobranças.
- A varredura prioriza a ordem menos recentemente tentada e impede que
  chamadas simultâneas escolham a mesma ordem dentro da janela de 50 s.
  Não recupera uma criação ainda sem ID do provedor. Uma aprovação
  observada fora da retenção continua em revisão até haver política
  validada de conciliação por carimbo confiável e disponibilidade.
- Confirmar saldo próprio da Ônix ou atualização confiável de vendas
  externas antes de cadastrar uma saída; capacidade da embarcação não é saldo.

### Verificação privada da conta real, sem cobranças
- O segredo de produção já cadastrado é `Pagamento_Mercado_Pago`. Não
  substitui os segredos de homologação e nunca vai para GitHub, navegador
  ou chat. A função aceita modo `production-verify` apenas no servidor
  verificado da Ônix. Um ADM autenticado na origem oficial pode verificar
  a conexão por consulta à conta; a resposta não traz a chave nem o ID.
- `production-reconcile-only` também permite conciliar ordens já registradas,
  com ID de vendedor da conta explicitamente confirmado em
  `ONIX_CHECKOUT_PRODUCTION_SELLER_ID` (não confundir com Client ID), assinatura
  de produção e segredo do reconciliador separados. Nenhum dos modos pode
  iniciar Pix ou cartão. Não habilitar conciliação real sem validar agenda,
  webhook, execução do job e entregas.
- A criação produtiva de ordens é uma etapa separada. Este patch não conecta
  o token ao site publicado ou verifica a conta real até que a função seja
  implantada e o ADM execute a consulta privada. Não é instrução para apertar
  Publicar, alterar o fluxo do WhatsApp ou fazer cobrança real.


### Isolated Orders POST gate

Creation stays off unless the existing isolated HTTPS origin/database checks pass,
`ONIX_CHECKOUT_STAGING_CREATE=private-test-only` and
`ONIX_CHECKOUT_STAGING_SELLER_ID` matches the Brazilian test seller returned by
the provider. It uses a synthetic payer, the staging return path, immutable
database cents and the persisted attempt UUID. After an ambiguous network failure,
retry the same attempt, never generate a fresh idempotency key.

The production adapter is still GET-only. Before enabling live POSTs, verify
the seller/app has both Checkout API Orders (Pix QR) and Checkout Pro Orders
(hosted card), the card-only UI when signed in, and the real approval, rejection
and expiration lifecycle with a separately approved controlled test. Do not
replace staging credentials or payer fixtures with production values.

Official docs: [Checkout Pro Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/create-order),
[Checkout API Orders](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/create-order/post).
