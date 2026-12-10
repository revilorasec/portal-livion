# Despesas e Reembolsos: padrão visual e critérios

O módulo usa três entradas: Dashboard, Despesas por pessoa e Cadastros. Os estilos e tokens estão limitados a `body.expense-app` em `expense-overview.css`; os demais módulos não mudam. Não foram acrescentadas dependências nem alterado o banco.

## Período e valores

- O mês atual é o padrão. Datas da compra e do pagamento são interpretadas no fuso `America/Sao_Paulo`.
- Despesas lançadas: soma de `requested_amount`, por `expense_id`, incluindo os dois tipos e excluindo rascunhos e cancelados. Recusadas permanecem no histórico de compras.
- Despesas reembolsáveis: subconjunto das lançadas, sem somar novamente no total geral.
- Pendentes: enviadas para aprovação, em análise ou com ajuste solicitado. O rótulo do ajuste permanece distinto na lista.
- Aguardando pagamento: saldo `pending_amount` positivo de despesas aprovadas, incluindo parcialmente reembolsadas.
- Reembolsos pagos: soma dos registros de pagamento pela data efetiva `paid_at`, inclusive quando a compra ocorreu em outro mês. A contagem de despesas usa os vínculos dos pagamentos; a tela também informa a quantidade de pagamentos.
- Os cards usam todo o histórico para determinar quais pessoas existem no diretório. Valores e contagens seguem o período. O titular sem despesas continua com card próprio.
- Consultas por pessoa, filas de aprovação e de reembolso, detalhes e exportações usam o mesmo período da compra. O histórico de pagamentos usa `paid_at`, identificado na tela. Depois de pagar fora do intervalo consultado, a tela muda para o mês do pagamento para permitir consultar o comprovante recém-enviado.

## Limitação do histórico de pagamentos da empresa

Uma despesa não reembolsável registrada representa uma compra informada como paga no lançamento. O cartão corporativo ou a conta vinculada permitem identificar sua origem quando disponíveis, mas não provam a quitação da fatura nem a baixa bancária. A interface e os relatórios exibem essa limitação. Não se criaram datas de pagamento nem comprovantes retroativos.

## Acesso

Somente o perfil `ADMINISTRADOR` consulta dados financeiros de terceiros. Permissões de aprovar, reembolsar e administrar cadastros continuam necessárias para as respectivas ações, mas não ampliam a leitura de dados de terceiros para um usuário comum. As empresas autorizadas também continuam sendo verificadas.

O diretório público ao módulo retorna somente `id` e `name`. Cards alheios são desabilitados. A autorização também se aplica nas APIs de despesas, Dashboard, pagamentos, agenda, alterações e anexos. As exportações usam o conjunto autorizado e validam o titular solicitado. As políticas existentes de RLS e a execução dos procedimentos financeiros por `service_role` foram preservadas.

## Cancelamento com preservação do histórico

Por decisão do usuário, a exclusão definitiva está desativada. A ação legada `FORCE_DELETE` é recusada inclusive para administradores. O botão “Cancelar lançamento” usa `CANCEL_EXPENSE`, mantendo a permissão anterior de exclusão, a restrição por titular e os bloqueios de valores já reembolsados, itens de reembolso e parcelas pagas.

O cancelamento exige motivo, altera o status para `CANCELADA`, zera o saldo pendente e registra auditoria com os valores anteriores, novos valores e a justificativa. A despesa, os anexos, as avaliações e as parcelas permanecem no banco; o lançamento sai dos totais. Esta alteração não cancela registros reais durante a publicação.

## Verificação realizada

- Testes das regras de soma sem duplicidade, fuso, fronteira do mês, aprovação, saldo, pagamento parcial, filtros e histórico.
- Testes dos handlers reais das APIs, com Microsoft Graph e banco simulados: dois perfis, inclusive usuário comum com todas as ações; bloqueio de consulta, agenda, edição, aprovação, pagamento e anexos de terceiros.
- Chrome sem interface em perfil isolado, com dados fictícios: Dashboard dos dois perfis, cards, URL direta, exportação, cadastros, eventos, formulário de lançamento e formulário de pagamento; desktop de 1440 px e tela de 390 px, sem transbordamento horizontal.
- Reconciliação independente com SQL dos 37 registros reais e do pagamento existente: total geral, reembolsáveis, pendências, saldo aprovado e pagamentos, no histórico completo e no período de dezembro. Conferido também o recorte individual.
- Inspeção de RLS e privilégios: os procedimentos de aprovação/pagamento não são executáveis por `anon`/`authenticated`; a leitura direta das tabelas depende das políticas existentes.

Não foi feito login de produção nos dois perfis, pois não havia sessões Microsoft de teste desses usuários disponíveis. Não foram criadas contas, alteradas despesas ou realizados pagamentos reais para testar. O teste de navegador valida o conteúdo das abas de exportação com uma implementação substituta de XLSX; o carregamento e a escrita do arquivo pela biblioteca externa permanecem no fluxo existente.

Comandos principais: `node --test tests/expense-overview.test.cjs tests/expense-overview-api.test.cjs tests/expense-reimbursement-workflow.test.cjs` e `node tests/expense-overview-browser.mjs`.
