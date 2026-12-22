# H07 — Acompanhar etapas do casamento

**Negócio:** Como casal, queremos organizar tarefas por etapa para acompanhar o andamento do planejamento.

**MVA:** agrupar tarefas de casamento por categoria livre, com sugestões como Local, Serviços contratados e Convidados.

**Regra:** contabilizar apenas tarefas da área e da categoria informada; não confundir notas com tarefas. **Automação:** contar concluídas e total por etapa. **Layout:** painel “Etapas do casamento” e sugestões no campo de categoria.

**Aceite:** uma tarefa “Local” aparece nesse grupo; ao concluí-la, a razão de concluídas aumenta; registros do apartamento não entram.

**História técnica:** `categoryProgress` em `src/insights.js`, filtro da área e sugestões em `src/main.jsx`, cartão em `src/AreaOverview.jsx`. Teste de domínio e exercício de interface com dados fictícios.

**Limite:** não é cadastro completo de fornecedores, contratos, convidados, custos ou aprovações do casal.
