# Mercado Pago: contrato de produção inativo

Não existe caminho de rede novo: nenhum endpoint importa este módulo e nenhuma
flag habilita cobranças. O adaptador de produção permanece somente leitura.
O contrato é avaliado apenas com objetos simulados, sem transações ou segredos.

| Método | Contrato candidato | O que precisa ser comprovado antes de ligar |
| --- | --- | --- |
| Pix QR/Copia e Cola | [Checkout API Orders/Pix](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix), ordem automática, e-mail real, expiração de 30 minutos na transação | Verificar no painel se o aplicativo já criado é habilitado para Checkout API Orders/Pix ou se precisa de um aplicativo separado sob o mesmo vendedor. Reconfirmar recebedor e resposta usando credencial de teste e autorização separada antes de qualquer teste real. |
| Crédito hospedado | [Checkout Pro Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/create-order), ordem manual, parcela única | Verificar que o checkout mostra só crédito tanto anônimo quanto logado. A [documentação de exclusões](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/additional-settings/exclude-payment-methods) descreve `wallet`, mas o ensaio isolado anterior retornou 400 com esse tipo e aceitou os cinco demais. A alternativa aceita não comprovou o caminho logado. Não remover a exclusão para contornar isso. |

Para uma ligação futura, use o UUID e o total em centavos congelados no banco,
fixe o vendedor e o aplicativo esperados e não coloque prova ou dados de contato
na URL de retorno. A rota fixa `/pagamento/retorno` é proposta para uma implementação
futura, não é publicada por esta mudança. A resposta de criação só pode informar
o ID e instruções; não confirma pagamento. HTTP 4xx/5xx e respostas inconsistentes
continuam ambíguos depois de um possível POST: conservar a mesma tentativa, sem
gerar outra chave, e reconciliar a consulta de status autenticada. Antes de ativar,
testar sem público o caso de resposta perdida, conciliar pedidos sem ID anexado e
validar confirmações, recusas e vencimento do provedor. Qualquer teste que movimente
dinheiro precisa de autorização específica e valor aprovado; abertura a clientes
fica para etapa separada.
