# Aviso Android de pagamento em homologação

Desligado por padrão. O despachante não aceita o banco público, chamadas de navegador, site de produção como banco nem uma inscrição copiada do celular de produção. Não altera o painel ou a função pública de avisos de pré-reserva.

- `ONIX_CHECKOUT_ENABLE=sandbox-only`
- `ONIX_CHECKOUT_STAGING_DB=https://<ref-supabase-isolada>.supabase.co` deve coincidir com a origem exata de `SUPABASE_URL`
- `ONIX_CHECKOUT_STAGING_ANDROID=isolated-enrollment`
- `ONIX_CHECKOUT_STAGING_ANDROID_ENDPOINT_SHA256`: hash SHA-256 minúsculo do endpoint FCM da inscrição criada no Android de testes e salva no mesmo banco isolado; nunca copie a inscrição real.
- `ONIX_CHECKOUT_STAGING_SWEEP_SECRET`: segredo separado, aleatório e de 32 a 200 caracteres. A chamada interna POST usa Authorization Bearer e não usa Origin. Não coloque o segredo ou o endpoint FCM no frontend, endereço, logs ou chat.

O ADM Android público continua inalterado. A homologação ainda precisa de configuração/inscrição explícita de um aparelho em origem HTTPS isolada com a chave VAPID de homologação correspondente ao `android-live` do banco isolado, mais confirmação visual do banner e do toque para voltar ao ADM. Nenhum disparo real é feito ao trabalhar neste ramo. Usar checkout simulado para testar; não reutilizar ordens, chaves ou inscrições de produção. A ligação do scheduler é separada.

O payload contém somente tipo de evento e UUID da ordem. O mesmo evento tem uma única linha de fila e toda tentativa usa o mesmo tópico FCM e a mesma tag no aparelho. Em janela de falha ambígua do provedor não se promete exatamente uma entrega; a identidade persistente evita alertas repetidos visíveis durante a substituição. O aceite do provedor não comprova exibição no aparelho.
