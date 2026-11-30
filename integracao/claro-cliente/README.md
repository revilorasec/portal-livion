# Portal Cliente Claro — leitura da planilha

Projeto existente: `Portal Cliente Claro`, ID `1Qk_wQkT_KInAoT-jRQ4H_AMj22M04Ns3Emjd9rT54_HQ6OlYXFFbQTEE`.

Fonte: planilha `1qNkjziGVqfn1cK_0UOMdM5TYM7tjPCNwP03ByFDKtag`, aba `CLARO_BD`.

Implantação existente, atualizada para a versão 3 em 30/11/2026:
`AKfycbzjKSmVCIHSPx2exz41wG42-oC-wkW6Hrzr5Axw_F2krNtjHEZH5G-j4hOLb58nSjcxyg`.

O serviço continua somente de leitura e mantém os mesmos 33 campos autorizados e a indicação `_entregaFormula`. O acesso à planilha e as configurações de compartilhamento não foram alterados.

Os nomes públicos do JSON permanecem estáveis. Os cabeçalhos atuais são reconhecidos por aliases:

| Campo público | Cabeçalho atual também aceito |
|---|---|
| Descrição | Descrição do Material |
| IW | RESERVA |
| CÓD. SAP | Material |
| BP/SGP/NS (Nº EQUIPAMENTO) | Nº Equipamento |

A comparação tolera diferenças de acentos, maiúsculas e pontuação. Cabeçalhos ausentes ou ambíguos retornam erro, nunca uma escolha silenciosa de coluna. A função Supabase `claro-data` preserva a verificação da sessão e recusa erros JSON da origem mesmo quando acompanhados de HTTP 200.

Validação: testes de compatibilidade com cabeçalhos anteriores e atuais, campos internos excluídos, fórmula de entrega preservada, duplicidade de cabeçalhos rejeitada e teste de tela com a resposta real da origem.
