# Emissão da RH Comércio e novo DANFE

Revisão de fontes oficiais: 14/12/2026. Escopo: NF-e modelo 55, com atenção ao retorno dos próprios bens do cliente após conserto, emitida pela RH Comércio, optante pelo Simples Nacional. Esta revisão não muda o regime da empresa nem a opção de apuração para 2027.

## Impressão e regime

O modelo da NT 2026.010 v1.10 mantém o quadro de ICMS/IPI, acrescenta totais de CBS, IBS estadual, IBS municipal e IS e reorganiza os itens. CRT e regime de apuração são informações distintas. A RH deve continuar identificada como CRT 1. Campos opcionais sem informação no XML ficam vazios; valores, protocolos e códigos não são deduzidos de uma nota de outra empresa. As alíquotas efetivas são impressas quando o XML contém redução de alíquota.

Fonte: [NT 2026.010, seções 4.1–4.6](https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?AspxAutoDetectCookieSupport=1&conteudo=bKlqICSxX2g%3D).

## IBS/CBS em 2026

O art. 348, III, “c”, da LC 214/2025 exclui as operações do Simples das alíquotas de teste de 2026. O §2º preserva o pagamento integral de PIS/Cofins nas hipóteses previstas. A adição de IBS/CBS não autoriza apagar indiscriminadamente os tributos antigos do emissor. A incidência e o preenchimento dependem da operação, da data e do regime.

Fonte: [LC 214/2025 consolidada, arts. 4º e 343–348](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm).

## Retorno para conserto

O retorno interno usa CFOP 5916; o interestadual usa 6916. Os itens e o XML de saída precisam acompanhar a operação selecionada. A chave da NF-e de remessa deve permanecer referenciada. A suspensão de ICMS exige as condições do Anexo IX, inclusive o prazo de retorno e suas prorrogações. Não se presume que o preço fiscal dos bens seja receita pelo serviço de reparo.

Fontes: [RICMS/MG 2023, Anexo IX, item 1 e subitens](https://www.fazenda.mg.gov.br/export/sites/fazenda/empresas/legislacao_tributaria/ricms2023/anexoix2023.pdf), [orientação oficial em decisão do Conselho de Contribuintes, pp. 8–9](https://www.fazenda.mg.gov.br/export/sites/fazenda/secretaria/conselho_contribuintes/acordaos/2025/3/25339253.pdf).

Para a hipótese confirmada de movimentação não onerosa dos próprios bens do cliente, o assistente apresenta CST IBS/CBS 410 e cClassTrib 410999 para conferência. A classificação não deve ser aplicada automaticamente a venda, peças cobradas ou serviço. A atividade 90 identifica operação não tributável do Simples. CST/CSOSN de ICMS e CST de IBS/CBS são campos diferentes.

Fontes: [classificação oficial SVRS](https://dfe-portal.svrs.rs.gov.br/Cff/ClassificacaoTributaria), [NT 2026.005 v1.01, seções 2–3](https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?AspxAutoDetectCookieSupport=1&conteudo=zSgnErINMF8%3D).

## Campos e versões atuais

A NT 2026.005 criou cAtivSN e tpRegimeIBSCBS, com implantação em produção em 14/12/2026. O emissor informa atividade 90 somente no enquadramento não tributável confirmado e exige escolha da atividade nas modalidades tributadas suportadas. O regime regular não é presumido.

Foi conferida a NT 2025.002 v1.61, publicada em 09/12/2026, inclusive a separação de datas dos campos e das validações. Os XMLs sintéticos de validação usam o pacote oficial PL 010i v1.02. Validação estrutural não é autorização da SEFAZ.

Fontes: [NT 2026.005 v1.01](https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?AspxAutoDetectCookieSupport=1&conteudo=zSgnErINMF8%3D), [NT 2025.002 v1.61 na SVRS](https://dfe-portal.svrs.rs.gov.br/NFE/DownloadArquivoEstatico/?sistema=NFE&tipoArquivo=3&nomeArquivo=NT_2025.002_v1.61_RTC_NF-e_IBS_CBS_IS.pdf), [cronograma da Receita Federal](https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/reforma-tributaria-do-consumo/orientacoes-da-reforma-tributaria/cronograma).

## Conferência e pendência conhecida

O rascunho identifica propostas ainda não aprovadas. O botão “Salvar conferência e baixar rascunho” permite revisar o documento após preencher a tributação, sem transmitir. A assinatura e transmissão continuam em ação própria e explícita.

A opção da RH Comércio para IBS/CBS em 2027 ainda não foi confirmada com a contabilidade. A revisão não escolhe recolhimento pelo DAS ou apuração regular, nem fixa alíquotas futuras. Outras operações e classificações exigem seus parâmetros específicos antes do uso.

Fonte: [manual oficial de opção pelo regime regular](https://www8.receita.fazenda.gov.br/simplesnacional/Arquivos/manual/Manual%20op%C3%A7%C3%A3o%20regime%20regular%20IBS%20e%20CBS%20no%20Simples%20Nacional.pdf).
