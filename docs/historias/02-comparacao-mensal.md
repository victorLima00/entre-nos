# H02 — Comparar despesas entre meses

**Negócio:** Como pessoa que acompanha seus gastos, quero comparar o mês selecionado ao anterior para perceber variações.

**MVA:** mostrar despesas do mês anterior e a diferença absoluta em relação ao mês atual da seleção.

**Regra:** a variação é despesa do mês selecionado menos a do anterior; a ausência de registros não prova que não houve gastos. **Automação:** calcular a competência anterior, inclusive em janeiro. **Layout:** cartão de comparação com ressalva de dados incompletos.

**Aceite:** janeiro compara com dezembro do ano anterior; receitas e outros meses não alteram a despesa; nenhuma porcentagem é inferida quando não há dados.

**História técnica:** `previousMonth` em `src/insights.js`, `totals` em `src/domain.js` e painel em `src/AreaOverview.jsx`. Testes de fronteira de mês e totais nos testes de domínio.

**Limite:** não estima inflação, saldos ou gastos não registrados; comparação é dependente da completude dos lançamentos.
