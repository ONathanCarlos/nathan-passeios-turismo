# Checkout Ônix — etapa 1, homologação

O catálogo público consultado em 19/12/2026 tem Escuna, Catamarã, Buggy,
Mergulho, Jardineira, Arraial do Cabo, Cabo Frio, Almoço e Lancha. Todos os
oito elegíveis já têm formulário estruturado de pré-reserva: sete
reutilizam `StandardForm` e Almoço tem formulário próprio. A lancha mantém
a pré-reserva existente e não entra no checkout, nem como parte de pacote.

| Passeio | Formulário | Vagas para pagamento futuro |
| - | - | - |
| Escuna, Catamarã, Jardineira, Arraial e Cabo Frio | `/passeios/{chave}/reserva` | Data/horário com saldo da Ônix para todo o grupo. |
| Buggy, Mergulho | `/passeios/{chave}/reserva` | Horários liberados no ADM após confirmar com operador. |
| Almoço | `/passeios/almoco/reserva` | Sem inventário; mantém o limite de tamanho de grupo do formulário, não um limite de lugares. |
| Lancha | Fluxo atual | Não elegível. |

A opção de horário não aparece para itens fora da lista habilitada,
inativos ou sem preço publicado. O valor é refeito com tarifa do CMS,
meias, crianças, taxa aplicável e forma de pagamento, e precisa bater
centavo a centavo com o valor revisado. As oito rotas são cobertas
por testes de catálogo e roteamento. O estoque não toma o limite nominal
da embarcação como saldo. Nenhuma disponibilidade real foi cadastrada.

A captura opcional de homologação agora grava a escolha e o aceite junto
com a mesma pré-reserva. O checkout usa os dados gravados para conferir
o método, idades, pacote, QR e preço. A escolha não pode ser trocada em
retry. Esta versão só captura quando frontend e banco de homologação estão
fixados e `ONIX_CHECKOUT_CAPTURE_REVIEW=isolated-review-v1`; instalações
existentes do WhatsApp não precisam do esquema nem da flag. Os scripts
SQL demonstrativos estão em `docs/testing` e não são publicados/aplicados
por este rascunho.

Antes da liberação: cadastrar horários e conferir saldo real com o
operador, inclusive intervalos de pacotes e check-in; conferir os cupons
com regras ainda não verificadas. O site mantém o WhatsApp para ausência
de autorização ou para um eventual passeio novo só do CMS sem formulário
e cotação verificados. O Mercado Pago real, os avisos e a publicação
não fazem parte desta homologação.

Verificação: rotas e regras de preço/capacidade (Vitest), dados descartáveis
no PostgreSQL com capturas atômicas para almoço e termos, e endpoint de
opções por passeio/data/grupo. Mudanças depois da revisão não chegaram
à retenção nem ao simulador do Mercado Pago.
