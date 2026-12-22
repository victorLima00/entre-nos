# H06 — Visualizar próximos prazos

**Negócio:** Como pessoa que planeja compromissos, quero ver tarefas vencidas e próximas para decidir o que fazer primeiro.

**MVA:** lista em ordem de data com pendências atrasadas e previstas para hoje e os seis dias seguintes.

**Regra:** somente tarefas pendentes com data até o fim da janela; sem data e concluídas ficam fora. **Automação:** classificar atrasos e ordenar prazos. **Layout:** painel de próximos passos, com identificação de atraso.

**Aceite:** uma tarefa atrasada aparece antes das futuras; uma tarefa concluída não aparece; um prazo após a janela não aparece.

**História técnica:** `upcomingTasks` em `src/insights.js` e painel em `src/AreaOverview.jsx`; teste de domínio para exclusões e ordenação.

**Limite:** a lista não envia alertas nem sincroniza com calendários externos.
