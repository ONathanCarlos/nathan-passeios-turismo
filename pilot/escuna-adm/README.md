# ADM de teste da Escuna

Piloto isolado da Ônix para pagamento integral. Não usa o Supabase, o CMS,
a disponibilidade, a autenticação, os clientes, os vouchers ou as notificações
da versão pública. Os valores **fictícios** são R$ 50 Pix e R$ 77 crédito.
Os registros ficam só na memória e desaparecem ao fechar o processo.

1. Crie uma pré-reserva fictícia para Pix ou crédito.
2. No painel de teste, confirme manualmente que conferiu a disponibilidade.
3. Libere o pagamento. O servidor cria a ordem de teste, preservando a chave de
   idempotência se a resposta for incerta. Não abra QR de sandbox em app bancário.
4. Consulte o pagamento. O servidor consulta a API e confere conta de teste,
   referência, ID da ordem, moeda, método e valor integral.
5. Só então confirme manualmente a pré-reserva. A confirmação repete a consulta.

O teste do GitHub usa apenas GET nas duas ordens de teste já executadas.
Ele exercita consulta e confirmação no painel com o resultado real do sandbox
sem gerar pedidos adicionais. A rotina de criação e de recusa é exercitada
localmente com provedor simulado; o Pix e o cartão reais de teste foram
exercitados separadamente antes deste painel. Não se deve usar o piloto como
servidor público. O link de cartão de sandbox não é garantia de que o gateway
já exclua todos os outros meios em produção; o reconciliador rejeita meios
divergentes.

## Execução isolada (Node 22+)

- Verificações locais: `node --test pilot/escuna-adm/core.test.mjs`.
- Teste conectado: workflow `ADM de teste da Escuna` no GitHub, na branch de teste.
- `server.mjs` aceita apenas loopback, um segredo local do ADM e o Access Token
  inserido por meio seguro. Requer `ONIX_ESCUNA_SANDBOX=1`,
  `ONIX_PILOT_ADMIN_KEY` (24+ caracteres) e `MP_SANDBOX_ACCESS_TOKEN`.
  Nunca use credenciais de produção.
- `mock.mjs` permite navegar sem credencial do Mercado Pago, com
  `ONIX_DEMO_KEY` local de 24+ caracteres. Nenhum serviço externo é chamado.

## Antes de produção

É necessário integrar com o ADM autenticado e o armazenamento persistente,
validar reserva de assento e expiração, calcular preço/cupom/taxas no servidor,
tratar webhook assinado e repetições, e testar o retorno do pagamento ao
sistema. Vouchers, notificações, atualização de vagas e a publicação não foram
alterados.
