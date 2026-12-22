# H09 — Organizar trabalho por projeto ou frente

**Negócio:** Como pessoa que organiza o trabalho, quero acompanhar tarefas por projeto e ver prazos próximos para planejar minha semana.

**MVA:** categorias livres com sugestões de Projetos, Entregas e Estudos e painel de tarefas por grupo.

**Regra:** considerar somente tarefas de Trabalho no espaço selecionado; o usuário escolhe o espaço e deve preservar a privacidade de informações corporativas. **Automação:** agrupar progresso e listar vencidas e tarefas dos próximos sete dias. **Layout:** painéis “Projetos e frentes” e “Semana de trabalho”.

**Aceite:** uma tarefa de Projetos aparece no grupo; tarefa sem data não aparece na agenda; tarefas de outras áreas não entram.

**História técnica:** funções `categoryProgress` e `upcomingTasks` em `src/insights.js`, seletores em `src/main.jsx` e painéis em `src/AreaOverview.jsx`. Testes de domínio e exercício de interface fictício.

**Limite:** não há integração com Google Calendar, controle de reuniões ou sincronização com ferramentas corporativas.
