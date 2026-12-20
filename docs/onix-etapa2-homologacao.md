# Ônix, fase 2: homologação integrada

A agenda em **ADM → Reservas → Vagas por data e horário** tem
migração vazia e controles independentes. Não usa a flag de pagamento,
não desconta reservas antigas e não cadastra horários fictícios.
A migração do checkout pode vir depois sem perder a revisão ou o saldo.

O fluxo só volta para a tela de pré-reserva quando houve rejeição
comprovadamente antes de iniciar a ordem (ex.: vagas insuficientes).
Se houve falha sem resposta conclusiva, vai para consulta e não tenta
cobrar de novo. O webhook assinado exige consulta ao provedor e o
voucher só muda para pago após a validação. Com a leitura privada do ADM
ligada, o status do pagamento aparece separado do andamento da reserva;
a informação não marca a vaga como confirmada nem habilita cobrança. A tentativa do agendador
independente foi testada com Vault/rede simulados, sem hospedar job.
No projeto real, as extensões Cron/Net estão disponíveis mas não
estavam habilitadas na checagem de 19/12; a agenda não estava instalada.

A base de pedidos reais permanece desativada. Antes de ativar:
1. Implantar só a agenda, testar em conta ADM e cadastrar horários/saldos reais.
   Verificar operação e encaixe de pacotes; manter fechadas as saídas não conferidas.
2. Confirmar acesso da aplicação comercial à criação Pix de Checkout API Orders
   e validar que o cartão hospedado oferece só crédito inclusive após login.
   Não inferir esses direitos a partir da leitura do perfil do vendedor.
3. Implantar o endpoint apropriado com verificação e proteção separada, configurar
   o webhook oficial, rodar e observar o primeiro job real de reconciliação
   em ambiente isolado. Se criação do provedor ficar sem ID, manter em revisão;
   não abrir nova tentativa sem reconciliar.
4. Validar aviso de pagamento no Android cadastrado na homologação. Configurar
   domínio/remetente do Resend e teste privado; o protótipo de e-mail não
   despacha sem link canônico revogável que corresponda à mesma reserva paga.
5. Combinar valor, método e condições do teste real com Nathan antes de qualquer
   ordem real; validar status, vagas, voucher e avisos. Só então preparar publicação.

Fontes primárias: [agendamento de Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions),
[notificações do Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/notifications),
[API de envio do Resend](https://resend.com/docs/api-reference/emails/send-email).
