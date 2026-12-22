# H03 — Examinar datas das despesas

**Negócio:** Como pessoa que acompanha suas despesas, quero agrupá-las por data para investigar quando estão concentradas.

**MVA:** lista cronológica de totais diários no mês selecionado.

**Regra:** usar a data informada no lançamento e somar somente despesas do mês selecionado. **Automação:** agrupar e ordenar por data. **Layout:** cartão “Despesas por data” com datas brasileiras.

**Aceite:** despesas da mesma data são somadas; dias sem despesas não são apresentados; lançamentos de outros meses ficam fora.

**História técnica:** `expensesBy` em `src/insights.js` e painel em `src/AreaOverview.jsx`; verificações de agrupamento nos testes de domínio.

**Limite:** a data registrada não comprova pagamento ou compensação bancária.
