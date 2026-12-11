# Campanha QR20

Link dos cartões: https://onixturismobuzios.com.br/qr20

1. Depois de publicar a versão que contém esta rota, abra **Admin → Config → Campanha QR20**.
2. Confira o percentual (padrão: 20%) e marque os passeios participantes.
3. Ative o controle e clique em **Salvar campanha QR20**. Sem essa configuração, o link não oferece desconto.
4. Abra o link em uma aba anônima e confira um passeio participante e outro que ficou de fora antes de imprimir ou divulgar o cartão.

A tarifa do passeio recebe o desconto. Taxas de embarque e jardineira são calculadas à parte; pacotes e cupons não acumulam com a campanha. QR5 e QR10 continuam com o fluxo anterior. Se o cartão anuncia 20%, mantenha o percentual em 20%.

Para pausar, desative o controle e salve. A configuração fica na linha `qr20` da tabela existente `modais`, gravada pelo CMS autenticado. Não é preciso criar tabela ou aplicar migração.
