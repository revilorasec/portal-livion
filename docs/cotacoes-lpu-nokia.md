# Cotações LPU Nokia

## Onde ficam os dados

A tabela `public.lpu_nokia` contém as cotações. CSS identifica uma solicitação da Nokia. Um PN pode ter várias solicitações, inclusive com valores diferentes. Há registros históricos sem CSS.

As imagens ficam em `00-PORTAL LIVION/COTAÇÕES LPU NOKIA/Fotos` no OneDrive corporativo. O aplicativo usa a conexão Microsoft central do servidor. Os operadores entram pelo Portal e não precisam de compartilhamento direto da pasta.

Cada vista (TopView, LowerView, FrontView e DetailView) guarda uma chave em `photos`. A tabela privada `lpu_nokia_drive_files` associa essa chave ao arquivo verificado do OneDrive. Os prefixos históricos `legacy/` e `esmart/` são identificadores preservados. A API resolve todos pelo mesmo cadastro de referências.

## Envio e consulta

- Use a operação `save` da API Nokia para fotos do formulário e de futuras importações. Envie cada arquivo no campo da vista correspondente. Não grave anexos diretamente em Storage.
- As fotos novas incluem CSS e vista no nome. Um identificador de versão evita sobrescrita. A API baixa o arquivo gravado e confere seu tamanho e SHA-256 antes de associá-lo à cotação.
- Uma foto pode ser reutilizada em mais de uma cotação. Retirar ou trocar a vista de um registro preserva o arquivo compartilhado. Evite renomear, mover ou apagar arquivos diretamente no OneDrive.
- A consulta exige as permissões do Portal. A operação `photos` emite URLs temporárias apenas para os registros solicitados. As credenciais do eSMART ficam separadas e exigem a ação de acesso.
- Em caso de falha de conexão, confira a autorização central Microsoft e o caminho da pasta antes de repetir o envio. Não publique links de compartilhamento para solucionar falhas de leitura.

## Implantação

Aplique `supabase/lpu-nokia-onedrive.sql` uma vez. A função `lpu-nokia-api` inclui os módulos locais, `_shared/portal-context.ts` e as dependências de conexão central de `expedicao-api`. A autorização é validada no servidor pela API do Portal. Para atualizar uma instalação com fotos preexistentes, confira todos os arquivos por conteúdo e todas as chaves do histórico antes da troca de origem.

Execute `node --test tests/lpu-nokia*.test.mjs tests/expedicao-central.test.mjs`. O teste de navegador requer `PLAYWRIGHT_PACKAGE` configurado.
