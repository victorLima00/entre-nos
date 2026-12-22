# H01 — Identificar categorias de gastos

**Negócio:** Como pessoa que organiza as finanças, quero enxergar quanto gasto por categoria para identificar concentrações de despesas.

**MVA (mínimo valor agregado):** um painel por mês com valores e participação percentual, inclusive lançamentos sem categoria.

**Regra:** somar somente despesas financeiras do espaço e mês selecionados; receita não reduz a despesa. **Automação:** agrupar, ordenar e calcular percentuais a partir dos lançamentos. **Layout:** painel “Despesas por categoria” e estado vazio.

**Aceite:** duas despesas da mesma categoria são somadas; outra competência e receitas ficam fora; sem categoria aparece como “Sem categoria”.

**História técnica:** implementar `expensesBy` em `src/insights.js` e renderizar em `src/AreaOverview.jsx`, usando os valores inteiros em centavos. Teste de domínio em `src/insights.test.js`; exercício da interface com API fictícia.

**Limite:** categorias com grafias diferentes são grupos diferentes; não detecta desperdício automaticamente nem importa transações.
