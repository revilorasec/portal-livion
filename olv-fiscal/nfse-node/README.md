# Conector NFS-e da RH Comércio

Conector Node/OpenSSL para a renegociação TLS 1.2 exigida pelo IIS da SEFIN Nacional. O Supabase continua responsável por autenticação Microsoft, Vault, assinatura XML, numeração, histórico e confirmação fiscal. Este componente faz somente o transporte HTTPS aos endereços oficiais.

O A1 é recebido por HTTPS, após autenticação HMAC com validade de 60 segundos. A chave permanece na memória da função durante a chamada. Não há banco, gravação em arquivo, logs de certificado, ACBr ou serviço fiscal pago. O servidor valida chave/certificado, validade e CNPJ configurado. Não aceita URLs livres, certificados de outra empresa ou conexões sem verificar o certificado do serviço oficial.

## Publicação preparada para Netlify Functions

Diretório base: `olv-fiscal/nfse-node`. Configuração: `netlify.toml`. Endpoint: `/nfse-transport`. Use uma conta/plano **Free**, sem recarga automática ou plano pago. O plano gratuito admite uso comercial e pausa quando os créditos terminam: [plataforma](https://www.netlify.com/platform/), [limites](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [pausa](https://docs.netlify.com/manage/accounts-and-billing/billing/resume-paused-projects/).

Variáveis privadas da função: `OLV_RHCS_CNPJ` e `OLV_NFSE_TRANSPORT_SECRET` (valor aleatório com pelo menos 32 caracteres). Nunca inclua esses valores no repositório. O Supabase usa o segredo de Vault `olv_rhcs_nfse_transport`, contendo `url` HTTPS do endpoint e a mesma `secret`. A função SQL `olv_rhcs_nfse_transport_get` é exclusiva do papel `service_role`.

A publicação e o envio do A1 a este segundo ambiente precisam da autorização do titular. O conector foi publicado no Netlify Free, com autorização do titular para o transporte transitório do A1. Consulte primeiro os parâmetros municipais e a DPS anterior. Não repita uma DPS cujo processamento permaneça incerto. A liberação de produção de NFS-e exige autorização em homologação.

Validação local: `node --test tests/olv-fiscal-nfse-transport.test.mjs` na raiz do portal, com as dependências sintéticas de testes indicadas por `OLV_TEST_DEPS`. A interoperabilidade HMAC, integridade, CNPJ, caminhos permitidos e proteção de replay são testados com certificado fictício.

Referências técnicas: [Deno/IIS mTLS](https://github.com/denoland/deno/issues/32245), [limitação de renegociação rustls](https://docs.rs/rustls/latest/rustls/manual/_02_tls_vulnerabilities/index.html), [endereços oficiais](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/apis-prod-restrita-e-producao).

Verificação em 07/12/2026: conexão TLS confirmada. O convênio de Santa Rita do Sapucaí está ativo em produção e não ativo em homologação. A DPS de teste nº 2 / série 100 foi autorizada em homologação com o leiaute 1.02 e chave alfanumérica. A emissão real de NFS-e foi liberada após essa autorização; a produção atual conserva o leiaute 1.01 durante a convivência oficial. A NF-e foi autorizada, corrigida e cancelada em homologação na SEFAZ-MG.
