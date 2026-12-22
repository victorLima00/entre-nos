# H10 — Exportar registros para análise

**Negócio:** Como pessoa que quer examinar seus registros fora do aplicativo, quero exportar o espaço em CSV para abri-lo em uma planilha.

**MVA:** um arquivo CSV com os registros das quatro áreas do espaço selecionado.

**Regra:** exportar todos os registros do espaço, independentemente dos filtros; não incluir contas, permissões ou usuários. **Automação:** serializar valores, escapar aspas e prefixar texto que possa ser interpretado como fórmula. **Layout:** botão de exportação e aviso de que o arquivo não é criptografado.

**Aceite:** valor de 1.234 centavos aparece como `12,34`; aspas são escapadas; texto iniciado por `=` é prefixado; filtros não restringem a exportação.

**História técnica:** `entriesCsv` em `src/insights.js` e download em `src/main.jsx`. Testes de serialização e neutralização de fórmulas em `src/insights.test.js`.

**Limite:** não há restauração automática; leitores de planilha podem interpretar CSV de modos diferentes. O evento de download não pôde ser confirmado no navegador de teste, embora o botão tenha exibido a mensagem de início.
