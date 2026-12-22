# H04 — Encontrar registros

**Negócio:** Como pessoa que usa qualquer área, quero buscar e filtrar meus registros para encontrar informações e tarefas rapidamente.

**MVA:** busca em título, categoria e observação, com filtros de tipo e situação.

**Regra:** situação pendente/concluída aplica-se apenas a tarefas; filtros afetam a lista, não os indicadores do espaço. **Automação:** busca sem diferença entre maiúsculas e acentos. **Layout:** campos de busca e filtros com mensagem quando não há resultados.

**Aceite:** buscar “alimentacao” encontra “Alimentação”; filtrar concluídas não inclui notas; mudar de área limpa os filtros.

**História técnica:** `filterEntries` em `src/insights.js`; controles em `src/main.jsx`. Testes de domínio e exercício de busca e isolamento dos totais com API fictícia.

**Limite:** busca apenas os registros carregados no espaço atual; não pesquisa anexos nem outros espaços.
