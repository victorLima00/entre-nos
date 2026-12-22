# H18 — Exportar tarefas para calendário

**Estado:** implementação local; sem aceite de negócio nem validação com Google Calendar real.

**Negócio:** como pessoa que organiza tarefas, quero exportar manualmente as tarefas pendentes com data da área e do espaço atuais para importá-las em um calendário externo.

**MVA e regra:** botão disponível nas quatro áreas, também para leitura. Usa os registros carregados do espaço atual, sem aplicar busca ou filtros. Inclui apenas tarefas pendentes com data; não inclui concluídas, tarefas sem data, notas ou registros de outros espaços ou áreas. Arquivo vazio não é baixado; informa a ausência de tarefas.

**Automação:** gerar localmente iCalendar UTF-8 com eventos de dia inteiro, `DTSTART;VALUE=DATE` e `DTEND;VALUE=DATE` exclusivo no dia seguinte, sem fuso. UID estável derivado do UUID da tarefa; inclui somente UID, título, data e timestamp de geração, além de propriedades obrigatórias de calendário/evento. Escapar texto e dobrar linhas em até 75 octetos, sem dividir UTF-8. Validar todos os eventos antes do download: data inválida, ano fora de 0001–9999, identificador ou texto inválido e UID repetido interrompem tudo com erro, sem tentativas automáticas. `9999-12-31` é rejeitada explicitamente porque seu fim exclusivo excede 9999.

**Interface:** botão de exportação manual, aviso de privacidade, escopo e limites, erros explícitos e indicação de início de download. O arquivo não é criptografado; ao importar, a pessoa entrega títulos, datas e identificadores ao serviço de destino.

**Aceite:** filtros não alteram a seleção; contexto de área/espaço é respeitado; dia bissexto e viradas são corretos; texto com quebras, barras, vírgulas e ponto e vírgula não injeta propriedades; linhas multibyte respeitam 75 octetos; qualquer falha de serialização impede o download; identificadores de uma tarefa permanecem iguais entre exportações.

**História técnica:** `src/calendarExport.js` serializa e valida, `src/CalendarExport.jsx` apresenta o comando e `src/main.jsx` o integra aos dados já carregados. `src/calendarExport.test.js` cobre seleção, limites, injeção, UTF-8 e ausência de download em falha. Não há migração, alteração de banco, OAuth, chamada externa ou sincronização.

**Verificação local:** testes automatizados e navegador com API fictícia. Com filtro ativo, o Blob gerado continha a tarefa e a data esperadas; a troca de área mostrou somente um calendário após correção de chaves duplicadas. O teste interceptou a geração do arquivo e não confirmou o download físico.

**Limites:** eventos sem horário, recorrência, convites ou lembretes; importação é manual, sem criação automática de eventos. Não é Google Calendar sincronizado. Alterações posteriores exigem nova exportação e reimportação, que pode gerar duplicatas ou ser tratada diferentemente pelo destino. A compatibilidade com calendários externos, inclusive Google Calendar, não foi validada nesta rodada; o download depende do navegador.
