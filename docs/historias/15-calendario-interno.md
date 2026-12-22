# H15 — Consultar datas dos registros em calendário

**Estado:** implementação local; ainda sem aceite de negócio nem validação com serviço real.

**Negócio:** Como pessoa que organiza planos, quero visualizar as datas já registradas em um calendário mensal para localizar compromissos e atividades.

**MVA:** calendário com navegação entre meses e listagem de registros do dia selecionado, limitado ao espaço e à área atuais.

**Regra:** mostrar somente registros com datas válidas da área selecionada; não converter datas de fuso nem incluir registros de outra área. Registros sem data não aparecem.

**Automação:** calcular os dias do mês, destacar a data atual e agrupar os registros pela data informada.

**Interface:** calendário mensal, botões para meses anterior e seguinte, dia selecionável, contador por dia e listagem com nome e tipo.

**Critérios:** mês bissexto inclui 29 de fevereiro; selecionar um dia mostra apenas registros daquela data e área; mudar de espaço ou área não mostra os registros anteriores; registros sem data ficam fora.

**História técnica:** funções puras de datas em `src/calendar.js`, interface em `src/MonthlyCalendar.jsx`, testes em `src/calendar.test.js`. A tela é integrada em `src/main.jsx` e não altera dados.

**Limite:** não cria eventos próprios nem suporta horários, notificações, convites ou sincronização Google Calendar.
