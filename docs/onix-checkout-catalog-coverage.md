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

Ainda para encerrar essa etapa: gravar a seleção aceita na mesma operação
da pré-reserva; então usar somente os dados gravados para consultar
preços de pacote/campanha e idades e repetir a cotação no servidor.
Cupons fora dos tipos verificados ficam fora da cobrança até ter regra
validada. Conferir que os horários de pacotes não se sobrepõem e respeitam
o check-in informado pelo operador antes de liberar. Um futuro passeio
somente do CMS mantém o WhatsApp até ter formulário e regra de preço
verificados. Despacho, Mercado Pago real e publicação não fazem parte
deste rascunho.
