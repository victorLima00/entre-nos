# H08 — Acompanhar apartamento por cômodo ou etapa

**Negócio:** Como casal, queremos agrupar tarefas do apartamento por cômodo ou etapa para visualizar o que está pendente.

**MVA:** categorias livres com sugestões como Cozinha, Reforma e Manutenção e progresso por grupo.

**Regra:** apenas tarefas da área de apartamento compõem o painel. **Automação:** agrupar e contar conclusão. **Layout:** painel “Cômodos e etapas” e sugestões de categorias editáveis.

**Aceite:** uma tarefa de Cozinha aparece no grupo Cozinha; notas ficam fora; uma tarefa de casamento não entra no painel.

**História técnica:** `categoryProgress` em `src/insights.js`, separação por área e sugestões em `src/main.jsx`, renderização em `src/AreaOverview.jsx`. Teste de domínio e exercício com API fictícia.

**Limite:** não existem cadastros próprios para imóveis, financiamento, prestadores, móveis ou garantias.
