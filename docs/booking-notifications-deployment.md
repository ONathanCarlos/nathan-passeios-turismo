# Ônix: avisos de reserva, recibo e voucher

## O que entra
- A pré-reserva é registrada como pendente como antes. Para novas reservas, cada navegador inscrito no ADM recebe um aviso genérico, sem nome, telefone, preço ou link privado na tela bloqueada.
- O cliente pode informar um e-mail opcional no formulário padrão (passeios/pacotes) ou no formulário de almoço. Não usamos o endereço para campanhas nem o colocamos no rascunho local. Sem e-mail, o fluxo não muda.
- O primeiro e-mail, **Recebemos seu pedido de reserva**, só entra na fila depois de o voucher ser emitido e seu link privado estar disponível. Inclui um PNG (exibido no corpo e anexado), dados do passeio e o link para o voucher atual. O texto esclarece que disponibilidade/embarque não estão garantidos.
- No ADM, **Confirmar pré-reserva** exige confirmação explícita e não registra pagamento. Com e-mail da reserva e voucher disponível, o cliente recebe **Reserva confirmada**, com imagem e link do voucher; o material não é comprovante de pagamento. O ADM também mostra o estado dos envios. **Enviado** significa que o provedor aceitou o e-mail, não que o cliente abriu ou que a caixa de entrada o aceitou.
- Se a emissão do voucher falhar, a reserva fica salva e o WhatsApp continua disponível. O e-mail completo espera o voucher ser gerado. Não criamos um voucher falso nem enviamos uma confirmação de pagamento.
- A fila limita tentativas, evita duplicatas por reserva e tipo de mensagem e não envia mensagens históricas na ativação. Não altera Mercado Pago, Pix, formas de pagamento, taxas ou preços.

## Antes de ativar
1. Conferir o ambiente Ônix (o repositório aponta ao projeto `tznharvftwgjpkqmxleb`, administrado pelo Lovable Cloud; não confundir com o Supabase legado ou com Jubarte).
2. Aplicar **uma única trilha** de migração: se o ambiente usa Drizzle, `0006_booking_notifications.sql`; se usa Supabase CLI, `20261211235000_booking_notifications.sql`. As duas cópias são equivalentes. Exige as migrações de vouchers e termos já aplicadas. Depois, implantar juntas as Edge Functions `public-data`, `admin-data` e `booking-notifications` a partir deste commit. Não publicar a interface antes do backend estar pronto.
3. No Resend, verificar um remetente da Ônix (idealmente use um subdomínio de envio), com os registros DNS indicados pelo provedor; desabilitar **click tracking** e **open tracking** para não reescrever links privados nem inserir rastreamento. Criar chave com permissão apenas de envio. Não enviar credenciais pelo chat.
4. Gerar uma única chave VAPID e manter o par entre implantações. Por exemplo: `npx web-push generate-vapid-keys --json`. A chave pública é distribuída aos navegadores do ADM; a privada nunca é distribuída.
5. Configurar em **Cloud → Secrets**, sem colocar nada no frontend/GitHub:

| Secret | Valor |
| --- | --- |
| `BOOKING_DELIVERIES_ENABLED` | `true` somente após criar a rotina e revisar os textos |
| `BOOKING_DELIVERIES_START_AT` | Data/hora ISO UTC a partir da qual se permite enviar. Configurar no momento da ativação, para não enviar retroativamente |
| `BOOKING_DELIVERY_SECRET` | Aleatório com pelo menos 32 caracteres; o mesmo no Vault do agendador |
| `BOOKING_PUSH_ENABLED` | `true` quando o push estiver pronto |
| `BOOKING_VAPID_PUBLIC_KEY` | Chave pública do par |
| `BOOKING_VAPID_PRIVATE_KEY` | Chave privada do par |
| `BOOKING_VAPID_SUBJECT` | `mailto:` seguido de um e-mail válido da operação |
| `BOOKING_EMAIL_ENABLED` | `true` apenas quando o remetente estiver verificado e a aprovação de envio ocorrer |
| `RESEND_API_KEY` | Chave de envio restrita |
| `BOOKING_EMAIL_FROM` | Remetente verificado, por exemplo `Ônix Turismo <reservas@notifica.DOMINIO>` |

6. No Supabase Cron (via Lovable Cloud), agendar `POST /functions/v1/booking-notifications` a cada minuto usando `pg_net`. O endpoint só aceita o segredo do worker, não uma chamada de cliente. Guarde a URL completa da função como `onix_booking_delivery_url` e o segredo como `onix_booking_delivery_secret` no Vault. Não copie segredo em SQL registrado. Não usar uma chave pública como segredo. Exemplo, após habilitar Cron e pg_net:

```sql
select cron.schedule(
  'onix-booking-notifications',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'onix_booking_delivery_url' limit 1),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-booking-worker-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'onix_booking_delivery_secret' limit 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 110000
  );
  $job$
);
```

Se o ambiente não oferece Vault/Cron, use um agendador confiável com o segredo configurado no seu cofre. Não habilite o e-mail nem o push antes de confirmar que a função responde a uma chamada de teste autorizada.

## Aceite antes de publicar
- Revisar os dois modelos de e-mail e o PNG. Ativar e testar inicialmente em ambiente de teste com endereço do responsável, sem enviar a clientes.
- Solicitar uma reserva de teste sem e-mail: deve salvar, permitir o WhatsApp e não enfileirar e-mail. Solicitar outra com e-mail: fica pendente, recebe o recibo com o PNG e link que abre o voucher correto. Repetir a emissão: não deve duplicar o e-mail.
- Confirmar manualmente no ADM, verificar breve confirmação no e-mail, sem marca de pagamento; conferir que reservas antigas não disparam mensagens.
- No Chrome de cada aparelho (Android e Windows), usar **Ativar avisos** em **ADM → Reservas** e autorizar notificações do site e do sistema operacional. Criar reserva de teste e verificar o pop-up com a aba fechada; clicar deve abrir o ADM. Não há extensão nem app separado.
- Conferir que desligar `BOOKING_DELIVERIES_ENABLED` suspende o envio e esconde o campo opcional sem bloquear reservas. Para retomar sem fila antiga, atualizar `BOOKING_DELIVERIES_START_AT`. Inspecionar apenas estados/contagem da fila; não registrar payload, e-mails nem links do voucher em logs.
