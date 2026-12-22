export const APP_REGISTRY = [
  {
    key: 'cotacoes-lpu-nokia', icon: '▤', eyebrow: 'Operações & Logística', title: 'Cotações LPU Nokia',
    description: 'Peças da TIM, preços oferecidos à Nokia e histórico por PN.',
    href: './cotacoes-lpu-nokia/index.html?v=1', companies: ['LIVION', 'RHCS'],
    actions: [
      { key: 'cotacoes-lpu-nokia.visualizar', label: 'Consultar cotações, valores e fotos' },
      { key: 'cotacoes-lpu-nokia.editar', label: 'Cadastrar e editar cotações e fotos' },
      { key: 'cotacoes-lpu-nokia.acesso', label: 'Consultar e editar link e senha da Nokia' },
    ],
  },
  {
    key: 'expedicao', icon: '▣', eyebrow: 'Operações & Logística', title: 'Expedição e Romaneios',
    description: 'Notas, caixas, pesagem e romaneios Nokia e Claro.',
    href: './expedicao/index.html?v=3', companies: ['LIVION', 'RHCS'],
    actions: [
      { key: 'expedicao.visualizar', label: 'Consultar notas e expedições' },
      { key: 'expedicao.nokia.acessar', label: 'Acessar expedição Nokia' },
      { key: 'expedicao.claro.acessar', label: 'Acessar expedição Claro' },
      { key: 'expedicao.editar_rascunho', label: 'Editar rascunhos' },
      { key: 'expedicao.gravar_caixas', label: 'Gravar caixas no BD' },
      { key: 'expedicao.gerar_romaneio', label: 'Gerar romaneios e concluir expedições' },
    ],
  },
  {
    key: 'olv-fiscal', icon: '▤', eyebrow: 'Fiscal', title: 'OLV Fiscal RHCS',
    description: 'Gestão fiscal exclusiva da RH Comércio · NF-e e NFS-e.',
    href: './olv-fiscal/index.html?v=0.3.13', companies: ['RHCS'],
    actions: [
      { key: 'olv-fiscal.visualizar', label: 'Consultar rascunhos e histórico' },
      { key: 'olv-fiscal.editar_rascunhos', label: 'Criar e editar rascunhos' },
      { key: 'olv-fiscal.revisar', label: 'Revisar e arquivar rascunhos' },
      { key: 'olv-fiscal.cadastros', label: 'Administrar cadastros' },
      { key: 'olv-fiscal.exportar', label: 'Exportar a base fiscal' },
      { key: 'olv-fiscal.emitir', label: 'Assinar e transmitir NF-e e NFS-e' },
      { key: 'olv-fiscal.eventos', label: 'Cancelar NF-e e registrar carta de correção' },
    ],
  },
  {
    key: 'rh',
    icon: '👥',
    eyebrow: 'Pessoas & Cultura',
    title: 'Recursos Humanos',
    description: 'Colaboradores, documentos, projetos e informações da equipe.',
    href: 'https://revilorasec.github.io/rh-livion/?v=1.8.4',
    companies: ['LIVION', 'RHCS'],
    actions: [
      { key: 'rh.visualizar_dados_basicos', label: 'Visualizar dados básicos' },
      { key: 'rh.visualizar_salarios', label: 'Visualizar salários' },
      { key: 'rh.visualizar_dados_bancarios', label: 'Visualizar dados bancários' },
      { key: 'rh.editar_funcionarios', label: 'Editar funcionários' },
    ],
  },
  {
    key: 'fretes',
    icon: '🚚',
    eyebrow: 'Operações & Logística',
    title: 'Transportadora',
    description: 'Cotações, propostas, coletas, entregas e acompanhamento operacional.',
    href: 'https://revilorasec.github.io/fretes-livion/?v=1.3.6',
    companies: ['LIVION'],
    actions: [
      { key: 'fretes.visualizar_valores', label: 'Visualizar valores de frete' },
      { key: 'fretes.criar_cotacao', label: 'Criar cotação' },
      { key: 'fretes.editar_cotacao', label: 'Editar cotação' },
      { key: 'fretes.aprovar_cotacao', label: 'Aprovar cotação' },
      { key: 'fretes.excluir_registro', label: 'Excluir registros' },
    ],
  },
  {
    key: 'despesas-reembolsos',
    icon: '💳',
    eyebrow: 'Financeiro & Gestão',
    title: 'Despesas e Reembolsos',
    description: 'Despesas empresariais pagas com recursos pessoais, aprovações e reembolsos.',
    href: 'https://portal.livionsolutions.com.br/despesas-reembolsos-v2.html?v=20',
    companies: ['LIVION', 'RHCS'],
    actions: [
      { key: 'despesas.visualizar', label: 'Visualizar despesas e reembolsos' },
      { key: 'despesas.criar', label: 'Criar despesas' },
      { key: 'despesas.aprovar', label: 'Aprovar, recusar e solicitar ajustes' },
      { key: 'despesas.reembolsar', label: 'Registrar reembolsos' },
      { key: 'despesas.exportar', label: 'Exportar relatórios' },
      { key: 'despesas.gerenciar_eventos', label: 'Gerenciar eventos' },
      { key: 'despesas.administrar', label: 'Administrar cadastros e permissões' },
    ],
  },
  {
    key: 'compras-cotacoes',
    icon: '🛒',
    eyebrow: 'Suprimentos & Operações',
    title: 'Compras e Cotações',
    description: 'Solicitações, comparação de fornecedores, pedidos e recebimentos integrados ao estoque.',
    href: 'https://portal.livionsolutions.com.br/compras-cotacoes.html?v=3',
    companies: ['LIVION'],
    actions: [
      { key: 'compras.visualizar', label: 'Visualizar compras e cotações' },
      { key: 'compras.criar_solicitacao', label: 'Criar solicitações' },
      { key: 'compras.cotar', label: 'Registrar cotações' },
      { key: 'compras.aprovar', label: 'Aprovar compras' },
      { key: 'compras.emitir_pedido', label: 'Emitir pedidos' },
      { key: 'compras.receber', label: 'Receber e dar entrada no estoque' },
      { key: 'compras.visualizar_valores', label: 'Visualizar valores' },
      { key: 'compras.gerenciar_fornecedores', label: 'Gerenciar fornecedores' },
      { key: 'compras.exportar', label: 'Exportar dados' },
    ],
  },
  {
    key: 'vtal',
    icon: '✓',
    eyebrow: 'Propostas & Requisitos',
    title: 'Checklist de Requisitos',
    description: 'Checklist da RFP com 268 requisitos, responsáveis, observações e classificação de atendimento.',
    href: 'https://portal.livionsolutions.com.br/vtal.html?v=2',
    companies: ['LIVION'],
    actions: [
      { key: 'vtal.visualizar', label: 'Visualizar checklist V.Tal' },
      { key: 'vtal.editar', label: 'Editar checklist V.Tal' },
      { key: 'vtal.exportar', label: 'Exportar checklist V.Tal' },
    ],
  },
];

export const COMPANY_REGISTRY = Array.from(new Set(APP_REGISTRY.flatMap((app) => app.companies)))
  .map((key) => ({ key, label: key }));

export const PROFILE_REGISTRY = [
  {
    key: 'ADMINISTRADOR',
    label: 'Administrador',
    description: 'Acesso total ao Portal, aplicativos, empresas e ações.',
    defaultApps: APP_REGISTRY.map((app) => app.key),
    defaultCompanies: COMPANY_REGISTRY.map((company) => company.key),
    defaultActions: ['*'],
  },
  {
    key: 'SOCIO',
    label: 'Sócio',
    description: 'Acesso gerencial aos aplicativos liberados, com permissões ajustáveis por usuário.',
    defaultApps: ['fretes'],
    defaultCompanies: ['LIVION'],
    defaultActions: ['fretes.visualizar_valores', 'fretes.editar_cotacao', 'fretes.aprovar_cotacao'],
  },
  {
    key: 'OPERACIONAL',
    label: 'Operacional',
    description: 'Acesso às rotinas operacionais, sem administração e sem dados sensíveis por padrão.',
    defaultApps: ['fretes'],
    defaultCompanies: ['LIVION'],
    defaultActions: ['fretes.visualizar_valores', 'fretes.criar_cotacao', 'fretes.editar_cotacao'],
  },
  {
    key: 'VISUALIZADOR',
    label: 'Visualizador',
    description: 'Somente visualização. Não edita, aprova, cria ou exclui.',
    defaultApps: [],
    defaultCompanies: [],
    defaultActions: [],
  },
  {
    key: 'FUNCIONARIO',
    label: 'Funcionário',
    description: 'Acesso individual ao Recursos Humanos. Vê somente os próprios dados.',
    defaultApps: ['rh'],
    defaultCompanies: ['LIVION'],
    defaultActions: [],
  },
];

export const APP_KEYS = APP_REGISTRY.map((app) => app.key);
export const COMPANY_KEYS = COMPANY_REGISTRY.map((company) => company.key);
export const ACTION_KEYS = APP_REGISTRY.flatMap((app) => app.actions.map((action) => action.key));
export const PROFILES = PROFILE_REGISTRY.map((profile) => profile.key);

