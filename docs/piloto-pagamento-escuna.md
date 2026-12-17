# Piloto local de pagamento integral da Escuna

Status: simulador local, sem integração com Mercado Pago. Nenhuma credencial, rota pública, mudança de banco, cobrança, voucher, e-mail ou push de verdade. A página só é incluída no Vite em desenvolvimento. As mensagens de cliente e ADM na tela são estados simulados.

## Como revisar
1. Em ambiente de desenvolvimento, execute `npm install` e `npm run dev`. Acesse `/teste-local/pagamento-escuna`.
2. Escolha Pix ou cartão de crédito e crie uma pré-reserva fictícia. O valor total é específico para o método, sem sinal. Os números são exemplos editáveis e não são preços do CMS.
3. No ADM simulado, confirme que verificou lugar e total. Simule a geração do Pix ou abertura do checkout, depois aprovação, recusa ou expiração.
4. Após a aprovação, confirme a reserva manualmente. Nenhum dado é enviado ao provedor ou persistido.

## Portão para o teste com Mercado Pago
- Separar os ambientes. Usar aplicação/contas de teste, segredo de teste inserido diretamente no servidor do ambiente de teste. **O prefixo da chave não é prova de que seja de teste.** Não usar clientes reais, domínio público nem chaves reais. Confirmar vínculo com a conta e a aplicação de teste antes do primeiro POST.
- Processar só Escuna avulsa; pré-reserva ou saldo de solicitação não equivalem a inventário garantido. ADM confere uma vaga no horário específico e mantém a vaga até a expiração. Registrar o método escolhido e o valor **integral**, aprovados no servidor, antes de criar ordem. Não confiar no valor recebido do navegador; o cálculo definitivo deve preservar preço do CMS, cupom válido e taxas aplicáveis. Só permitir uma ordem aberta; conferir/cancelar a anterior antes de trocar método ou emitir outra.
- Pix na API de Orders (QR dinâmico e Pix Copia e Cola), cartão no Checkout Pro hospedado. Testar exclusão efetiva de débito, dinheiro, saldo e outras carteiras inclusive com sessão autenticada. Checar exigências do provedor para turismo, condições da conta, e-mail do pagador e prazo mínimo de Pix; alinhar o prazo da ordem com a validade da vaga.
- Na criação, persistir chave de idempotência e o vínculo da ordem com a pré-reserva. Na confirmação, validar webhook e consultar a API no servidor; conferir identidade da conta, referência, método, moeda, valor efetivamente pago e status final. Não aceitar redirecionamento ou comprovante enviado como prova. Tratar duplicidade, notificação fora de ordem, retorno atrasado e estornos; emitir aviso sem confirmar vaga automaticamente. Recusa e expiração não devem emitir confirmação.
- Guardar registros e segredos em backend isolado, não dentro do repositório; simular duplicidade, recusa, expiração e aprovação antes de falar sobre produção. Não usar créditos do agente Lovable nem publicar sem autorização de Nathan. O fluxo de voucher/e-mail e o aviso real ficam para após a verificação da persistência.

## Referências do provedor
- [Pix via Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix)
- [Checkout Pro via Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/create-order)
- [Restrições do checkout](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/additional-settings/exclude-payment-methods)
- [Webhooks](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/resources/notifications/webhooks)
