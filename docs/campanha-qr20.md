# Campanha QR20

Link dos cartões: https://onixturismobuzios.com.br/qr20

1. Em **Admin → Passeios**, ajuste o preço convencional (dinheiro/Pix). Esse é o preço normal do site e a base dos QR5 e QR10.
2. Em **Admin → Config → Campanha QR20**, selecione os passeios e cadastre o preço cheio de tabela que a Ônix efetivamente pratica, sem usar preço de referência artificial.
3. O QR20 aplica 20% somente sobre esse preço de tabela. Se ficar igual ou acima da tarifa convencional, o painel avisa e o passeio não será ofertado no QR20. Não há ajuste automático nas tarifas do CMS.
4. Ative e salve. Confira o link em aba anônima antes da divulgação e confira que a descrição do cartão informa “20% sobre o preço de tabela. Não cumulativo com outras promoções. Taxas à parte.”

Exemplo: preço cheio R$ 100, preço convencional R$ 90. QR5 = R$ 85,50; QR10 = R$ 81; QR20 = R$ 80. Taxas são calculadas separadamente. Pacotes e outros cupons não acumulam com a campanha.

A configuração fica na campanha `qr20` da tabela existente `modais`. Para pausar, desative e salve. Não há migração.
