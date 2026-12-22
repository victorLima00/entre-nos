# H05 — Ver progresso por área

**Negócio:** Como pessoa que acompanha planos, quero saber quantas tarefas foram concluídas e quantas estão pendentes ou atrasadas em cada área.

**MVA:** contadores de total, concluídas, pendentes e atrasadas.

**Regra:** atraso significa tarefa pendente com data anterior à data local; uma tarefa sem data não está atrasada. **Automação:** recalcular contadores após atualizar registros. **Layout:** painel de progresso disponível nas quatro áreas.

**Aceite:** concluir uma tarefa retira-a de pendentes e atrasadas; notas não entram nos contadores; sem data não é atraso.

**História técnica:** `taskSummary` em `src/insights.js`; `AreaOverview` recebe apenas registros da área. Teste de domínio cobre concluídas, pendentes e sem data.

**Limite:** data local do navegador e atualização quando a tela é renderizada; não há notificação de mudança de dia.
