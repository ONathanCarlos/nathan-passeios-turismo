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
3. Rode `npm run dev` e visite o formulário de escuna; o link de teste
   abre em `/passeios/escuna/pagamento-teste`. Entre no ADM para acessar
   `/admin/pagamentos-teste` e defina vagas e tarifa fictícias para a data.
4. Envie uma pré-reserva com e-mail fictício obrigatório. Ela não reduz o saldo.
   No ADM, confira a vaga e libere. Só então as vagas ficam retidas.
   Simule aprovação no ADM em modo mock e o cliente verá o status confirmado
   ao voltar/atualizar, com PDF marcado TESTE e o botão de WhatsApp. No ADM,
   o botão abre a conversa com o cliente, sem enviar automaticamente.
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

- A fila única de pagamento é gravada na mesma transação de confirmação, mas
  **não há envio de Resend ou push neste branch**. O ADM de teste já mostra a
  confirmação e os itens pendentes. Não inserir chaves até definir domínio,
  remetente e worker idempotente; nenhum aviso externo foi enviado.
- Capacidade, tarifa, regras de píer e inventário são **fixtures administradas
  no teste**. Não consomem reservas reais; cupons, adaptações dos vouchers
  oficiais, sincronização com comercial e política de retenção exigem
  revisão antes de produção.
- Se o provedor não confirmar estado terminal não pagável, a vaga não é
  liberada ao expirar a janela local. A aprovação que chega depois da janela
  vai para revisão, sem voucher. Há reconciliação pelo webhook e pelo botão
  de consulta; falta validar recuperação operacional e fila periódica para
  webhooks não entregues, estornos e ordens sem vínculo.
- Antes de qualquer lançamento: teste DB/concorrência e cancelamentos num
  Supabase separado; valide webhooks, Pix e checkout exclusivo de crédito de
  ponta a ponta sem dinheiro real; vincule inventário e preço oficiais,
  dados/política de privacidade, vouchers, avisos e Resend; obtenha aprovação
  explícita para publicação. As fixtures não são reserva nem pagamento real.
