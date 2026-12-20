# Preparar agenda real no ADM, sem ativar pagamentos

Branch de revisão sobre a main atual. Não mesclar/publicar nem aplicar no
projeto real como parte deste teste. Não há dados iniciais em
`20261218224000_onix_departure_admin.sql`; horários e saldo só entram quando
o operador autorizado os cadastrar. A camada não modifica o WhatsApp, o
fluxo pré-reserva, o contador público, a confirmação manual, a conexão
Mercado Pago, avisos ou vouchers.

**Portões independentes:** o próprio painel Privado do ADM descobre a função
assinada em `https://onixturismobuzios.com.br`. Em produção **não** é
necessário configurar uma flag no bundle Lovable. A aba continua ocultando o
botão se o servidor não estiver configurado, a sessão estiver inválida ou a
tabela estiver indisponível. O servidor só aceita chamadas de `admin-data`
depois da autenticação ADM existente. O editor exige
`ONIX_DEPARTURE_ADMIN_ENABLE=1`, explicitamente no servidor. A verificação de
origem aceita o domínio oficial exato. Uma prévia separada exige
`ONIX_DEPARTURE_ADMIN_STAGING_ORIGIN` com a URL HTTPS exata da prévia e
`VITE_ONIX_DEPARTURE_ADMIN=1` no build da prévia. Sem depender disso, o
teste local abaixo executa a função com interceptação. Não publique para
resolver uma configuração ausente; mantenha a mudança em revisão.

**Teste descartável:** instale dependências de fixture em diretório
independente (`@electric-sql/pglite@0.3.15`, `esbuild@0.25.12`,
`@supabase/supabase-js@2.105.4`) e execute
`ONIX_E2E_DEPS=/pasta/teste node docs/testing/onix-departure-admin-isolated.mjs`.
O script intercepta chamadas, usa exatamente o SQL vazio e testa sessão,
origem, flags, edição/revisão, acesso de banco, ausência de pedidos e
preservação do caminho manual. Nenhum acesso é feito ao projeto real.
O teste UI é `npm run test -- src/test/checkoutSlotsAdmin.test.tsx`.

**Depois de revisão, somente com autorização de mudança e ambiente
isolado:** confira privilégios e ausência de implantação parcial, aplique
apenas a migração de agenda, instale o `admin-data` atualizado sem mudar o
resto, confirme tabela vazia, usuário ADM e comportamento legado, e só então
valide a descoberta/configuração. No ADM, registre a saída e o saldo livre
real conferidos com o parceiro, não a lotação física. Zero fecha o horário.
Se houver conflito de revisão, atualize e confira o saldo de novo. Não use
horários do teste.

Checkout em uma fase posterior deve reaproveitar essa mesma tabela e RPC;
remova as criações duplicadas da migração de integração no ramo de teste
antes de tentar juntar os dois caminhos. Não faça drop/reseed, nem some o
estoque de agenda ao contador diário legado. Deixe qualquer flag de
pagamento/confirmador compartilhado desligada até a integração ser revisada.
