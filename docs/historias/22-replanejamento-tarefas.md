# H22 — Replanejar manualmente tarefas atrasadas ou sem data

**Estado:** proposta de negócio não implementada; hipóteses e aceite do usuário pendentes. O Arquiteto identificou riscos que bloqueiam a ativação. Não há validação com Supabase real.

## Origem, evidências e rastreabilidade

- O [diagnóstico](../diagnostico-e-valor.md) identifica acompanhamento de tarefas como cobertura parcial, sem linha de base de uso ou valor percebido. A estimativa local permanece **5,0/10**; esta história, por si só, não altera a métrica nem comprova valor.
- A [visão e os requisitos](../visao-e-requisitos.md) descrevem tarefas de Casamento e Apartamento, com responsabilidades e aprovações ainda em aberto; não definem uma regra de replanejamento.
- H05 trata contagens de progresso; H06 trata prazos próximos por área; H15 mostra datas existentes no calendário; H18 exporta tarefas com data; H20 localiza pendências carregadas. O formulário existente permite editar datas individualmente, mas essas histórias não oferecem o fluxo de revisão em lote proposto. A H20 também alerta que os dados carregados não garantem snapshot, completude ou atualidade.
- Evidência local consultada: `entries` contém tarefas por `space_id` e `area`, `entry_date`, `done`, título, categoria, detalhes, autoria e criação; o esquema permite `entry_date` nulo para tarefa. O aplicativo já usa permissões do espaço e consultas/atualizações de registros. Isso não prova que sua autorização esteja correta em um Supabase real, nem que uma operação concorrente seja protegida.
- O recurso aqui proposto limita-se a tarefas pendentes de **Casamento** e **Apartamento** do espaço atual. Não presume implementação, preferência confirmada, aprovação do usuário ou resultado medido.

## Pessoa, necessidade e valor esperado

Como pessoa que organiza o Casamento ou o Apartamento em um espaço compartilhado, quero escolher novas datas para tarefas pendentes atrasadas ou sem data, revisar cada alteração e confirmá-la explicitamente, para manter o planejamento atualizado sem atribuir prazos que eu não escolhi.

**Valor esperado:** tornar o ajuste de prazos mais deliberado e reduzir tarefas sem planejamento vigente. Benefício esperado, ainda sem evidência de uso, satisfação ou redução de atrasos.

## MVA (mínimo valor agregado)

No espaço selecionado, apresentar tarefas pendentes atrasadas ou sem data de Casamento e Apartamento que a pessoa já pode consultar. A pessoa escolhe uma data válida igual ou posterior a hoje para cada item, revisa os itens e suas datas, e confirma explicitamente. O sistema altera somente a data de cada tarefa confirmada e informa o resultado **por item**, inclusive sucesso, falha, conflito/desatualização quando detectável ou resultado indeterminado. Nenhuma data é sugerida ou gerada automaticamente.

## Escopo e regras de negócio propostas

1. **Contexto e elegibilidade:** considerar somente tarefas (`kind = tarefa`) não concluídas (`done = false`) do `space_id` atual e das áreas Casamento e Apartamento, desde que a pessoa tenha acesso conforme as permissões já existentes. Mostrar como elegíveis tarefas com data civil válida anterior a hoje ou sem data (`null`/vazio, conforme o contrato efetivamente recebido). Uma tarefa com data de hoje ou futura não é elegível. Notas, tarefas concluídas, Finanças, Trabalho e outros espaços ficam fora.
2. **Data civil:** hipótese prudente para hoje é a data civil local do dispositivo, sem conversão de fuso. Nova data deve ser uma data real no formato aceito pelo produto e ser hoje ou posterior, dentro do calendário suportado (`0001-01-01` a `9999-12-31`, sujeito a confirmação técnica). Data antiga inválida não deve ser classificada como atrasada nem corrigida silenciosamente; exibi-la separadamente como não classificável/erro, sem incluí-la no conjunto de replanejamento até regra do PO.
3. **Escolha manual individual:** a pessoa escolhe e revisa a nova data de cada tarefa. Não atribuir uma data padrão, não inferir uma data a partir do título, categoria, vizinhança, calendário ou outro item, não distribuir datas automaticamente e não preencher itens sem escolha. Nenhum item sem data escolhida pode ser confirmado.
4. **Revisão e confirmação:** antes de qualquer escrita, apresentar os itens selecionados com título, área, data atual (ou “Sem data”), nova data escolhida e indicação de alterações. Exigir ação explícita de confirmação identificando que as datas serão atualizadas. Cancelar mantém os registros e as escolhas em estado revisável, sem gravação. Se a data civil mudar antes da confirmação, revalidar todas as novas datas; uma data que passou a ser anterior a hoje deve ser corrigida manualmente antes de prosseguir.
5. **Preservação:** para cada tarefa, alterar somente `entry_date`. Título, categoria, detalhes, estado, área, tipo, espaço, autoria, criação e quaisquer outros campos não relacionados permanecem como estavam; não duplicar, recriar, concluir ou excluir tarefas. A autorização existente de leitura/edição continua sendo obrigatória: leitor não pode gravar; editor/proprietário só pode alterar dentro do espaço permitido. A interface não substitui a validação de autorização do serviço/banco.
6. **Execução por item:** resultados podem diferir entre tarefas. Não prometer atomicidade da seleção inteira: um item pode ter sucesso enquanto outro falha, entra em conflito ou fica indeterminado. Mostrar contagem e estado individual sem converter falha/desconhecido em sucesso. Permitir revisão do que foi concluído e do que permanece pendente.
7. **Falha ou resultado incerto:** não realizar retry automático, inclusive após erro de rede, mudança de área/espaço, retorno à tela ou recarga. Em resultado indeterminado, explicar que a atualização pode ou não ter sido aplicada e orientar a pessoa a atualizar/consultar os dados antes de decidir se repete. Não afirmar que uma gravação falhou apenas porque a resposta não chegou.
8. **Concorrência e contexto em voo:** outro editor/aba pode modificar ou concluir a tarefa depois da lista ou revisão. O resultado de uma operação iniciada pode chegar após espaço, usuário ou área mudarem; não deve contaminar a tela do contexto novo. A requisição iniciada, contudo, pode ainda ser aplicada no contexto original. Não há versão de registro nem transação global nesta proposta: não se promete bloqueio de escrita concorrente, comparação atômica entre revisão e gravação, rollback de itens bem-sucedidos ou cancelamento do que já foi enviado.
9. **Duplicidade e recarga:** evitar envio duplo enquanto a confirmação está em andamento e não permitir o mesmo ID mais de uma vez na mesma revisão. Isso não impede repetição entre abas, recarga ou tentativa posterior após resultado indeterminado. Como a operação é atualização, não deve criar uma segunda tarefa; ainda assim, uma repetição pode sobrescrever uma data alterada por outra pessoa e produzir um resultado confuso. Antes de repetir, a pessoa deve conferir o estado recarregado.
10. **Limites explícitos:** não inclui sugestão automática, calendário externo/sincronização, notificações, atribuição de responsáveis, aprovações entre participantes, criação ou conclusão de tarefa, edição de outros campos, política nova de permissões, garantia de snapshot, transação de lote, histórico/versionamento ou restauração de estado.

## Automação e interface propostas

**Automação / regras**

- Filtrar e classificar somente os registros elegíveis que estejam carregados para a área e o espaço atuais; estados de carregamento/erro não podem ser confundidos com lista vazia.
- Validar a data escolhida no calendário e compará-la como data civil com hoje. Se o relógio/data atual não puder ser validado, impedir confirmação e informar o problema.
- Revalidar seleção, contexto, autorização disponível e datas antes de enviar. A validação local não elimina corrida entre leitura e escrita.
- Enviar a alteração somente após confirmação. Não usar criação/upsert para replanejar; não repetir automaticamente. A estratégia de gravação e o tratamento de concorrência dependem da análise de Arquiteto/TechLead.
- Associar cada resposta ao item e ao contexto que originaram a operação. Resultados tardios podem ser exibidos apenas quando for seguro; se o contexto mudou, não mostrar os dados antigos na tela atual e não apresentar o resultado como pertencente ao espaço novo.
- Manter status por item (por exemplo: pronto para confirmar, em andamento, confirmado, falhou, precisa revisar ou resultado indeterminado). A taxonomia e o modo de reconciliar uma resposta tardia exigem definição técnica e aceite de negócio.

**Interface / layout**

- Acesso pela área de Casamento ou Apartamento; identificar espaço e área de cada item em todo o fluxo, inclusive na revisão dos dois agrupamentos.
- Lista de elegíveis com título, categoria quando disponível, data atual ou “Sem data” e controle para escolher data. Informar separadamente itens não classificáveis, sem tratá-los como elegíveis por inferência.
- Revisão antes de gravar, mostrando cada item e a nova data, com ações distintas para cancelar/voltar e confirmar. Confirmação indisponível se não houver mudança válida escolhida, ou se houver data inválida/antiga.
- Após envio, mostrar resultado individual, inclusive parcial/indeterminado, e destacar quais itens ainda requerem consulta ou decisão. Erros preservam informação suficiente para revisão, sem sugerir retry automático.
- Mensagens de carregamento, vazio, falha de carga, mudança de contexto e resultado incerto distintas; não revelar registros de outro espaço. Ações desabilitadas conforme permissão existente. Layout responsivo e navegação por teclado devem ser avaliados.

## Critérios de aceite verificáveis

1. **Escopo:** com dados fictícios em mais de um espaço e área, aparecem somente tarefas pendentes de Casamento e Apartamento do espaço atual que estejam atrasadas ou sem data, incluindo ambas as áreas mesmo que a pessoa tenha aberto o recurso a partir de uma delas. Concluídas, notas, Finanças, Trabalho, datas de hoje/futuras e tarefas de outro espaço não entram. Trocar espaço/conta não deixa conteúdo anterior visível.
2. **Elegibilidade temporal:** com hoje fixado em `2026-03-01`, `2026-02-28` é elegível como atrasada; `2026-03-01` e `2026-03-02` não são; `null` é elegível como sem data. Data impossível como `2026-02-30`, formato inválido e tipo inesperado não são classificados como atrasados ou sem data: recebem estado separado e não podem ser confirmados até haver regra definida. Testar dia bissexto, virada de mês/ano e limites de calendário.
3. **Escolha e limites:** pessoa consegue escolher datas independentes para vários itens. Datas válidas hoje e no futuro são aceitas; ontem, datas impossíveis, vazias e fora dos limites são recusadas com mensagem associada ao item. Nenhuma data aparece pré-preenchida por sugestão automática. A mudança de dia antes da confirmação revalida o que foi escolhido.
4. **Revisão e confirmação:** toda alteração é mostrada com item, data anterior e data nova antes de qualquer gravação. Sem confirmação explícita, nenhuma escrita ocorre. Cancelar ou voltar mantém registros inalterados; itens sem data nova ou com validação falha não são enviados.
5. **Preservação e autorização:** após sucesso, somente a data da tarefa escolhida muda; todos os demais campos permanecem iguais. Leitor não consegue confirmar alterações. Editor/proprietário usa permissões atuais do espaço; tentativa sem acesso ou com contexto divergente não aparece como sucesso. Validar regras com contas fictícias e, quando autorizado, no Supabase real isolado.
6. **Por item e parcial:** simular uma seleção em que uma atualização tem sucesso, outra falha e outra fica indeterminada. A interface informa cada resultado distintamente, mantém claro o que foi efetivamente confirmado e não comunica o lote inteiro como sucesso ou falha. Não há rollback prometido para o item já atualizado.
7. **Falhas e retry:** falha de validação não envia escrita. Falha de rede ou resposta inconclusiva preserva o estado como incerto, sem retry automático. Atualizar dados permite conferir o valor persistido antes de uma nova ação; não se presume se a tentativa anterior foi aplicada.
8. **Concorrência:** simular tarefa alterada/concluída por outra sessão após listagem e após revisão. Não sobrescrever outros campos; detectar e apresentar conflito quando possível. Se a infraestrutura não conseguir detectar corrida de forma confiável, documentar o limite e não alegar proteção atômica. Critério de bloqueio/aceitação de conflito depende de decisão técnica e do PO.
9. **Operações duplicadas:** duplo clique durante envio não inicia duas operações simultâneas na mesma interface; o mesmo ID não consta duas vezes na confirmação. Recarregar ou abrir outra aba pode perder o estado local e não deve disparar novamente uma escrita automaticamente. Repetir manualmente após incerteza requer consulta/revisão; registrar risco residual de repetição concorrente.
10. **Resposta tardia:** iniciar gravação e trocar espaço/conta/área antes da resposta. Resultado tardio não aparece como dado do contexto novo nem altera a tela nova; informar, quando possível, que a operação do contexto original pode ter sido concluída. Testar também retorno ao contexto original sem confiar em estado obsoleto.
11. **Estados de interface:** carga em andamento, erro, conjunto vazio, itens não classificáveis, sucesso completo, resultado parcial e resultado indeterminado são distinguíveis. Falha de carregamento não se apresenta como ausência de pendências.
12. **Sem efeitos colaterais:** não cria, exclui ou conclui tarefa, não altera outros campos, não dispara notificação ou calendário, não muda tarefas de outro espaço e não realiza novas tentativas automáticas.

## Dependências, lacunas de aceite e questões ao PO

- Depende de tarefas existentes, seleção de área/espaço, data civil, formulário de atualização e permissões atuais. H20 mostra apenas registros carregados e não garante leitura completa; não tratar a lista como fotografia atual do banco.
- **PO precisa confirmar antes do aceite:** se a data de referência é a data civil local do dispositivo; quais entradas são exatamente “sem data” e como lidar com dados legados inválidos; suporte ao limite `0001–9999`; se a revisão sempre usa uma data individual por tarefa (hipótese desta história) ou deve oferecer também uma data comum explicitamente escolhida; quando considerar conflito impeditivo; texto e alcance da confirmação; e se uma atualização parcial pode prosseguir com itens válidos quando outros forem inválidos.
- Também requer decisão de negócio sobre como a pessoa deve reconciliar resultado indeterminado, e se o recurso serve a leitor apenas para consulta ou deve ficar oculto/desabilitado para esse perfil. Hipótese prudente: leitor pode visualizar itens, mas não iniciar confirmação.
- **Arquiteto:** recomendou não ativar o replanejamento como seguro sem solução para resultados incertos, alterações concorrentes e requisições que podem terminar após recarga. Filtros pela data anterior reduzem conflitos, mas não detectam uma mudança A→B→A nem impedem clientes antigos de sobrescrever datas. Um marcador local com coordenação entre abas também não protege outros dispositivos ou dados locais apagados.
- **TechLead e PO:** precisam definir o escopo da revisão por área, as garantias possíveis e a reconciliação de resultados incertos antes da implementação. Uma leitura posterior não comprova que uma requisição anterior terminou. A interface não substitui autorização no banco; não há decisão de ativação nem aceite.

## História técnica preliminar — para análise, não decisão de arquitetura

Entregar um fluxo restrito a Casamento/Apartamento que consome registros carregados dessas duas áreas no espaço atual, apresenta elegibilidade e permite selecionar/revisar uma data civil por tarefa. Antes de gravar, validar contexto, campos, estado pendente e permissões disponíveis; após confirmação, atualizar somente a data e correlacionar o resultado com o item e o contexto de origem. Expor estados parciais e indeterminados, impedir retry automático e evitar que respostas tardias contaminem outro contexto. Preservar os contratos, campos e autorizações existentes.

Arquiteto/TechLead devem decidir a fronteira entre seleção, validação, atualização e reconciliação, a forma de impedir duplo envio na interface, como detectar conflitos sem versionamento, se uma reconsulta prévia é viável e quais garantias realmente existem. Uma reconsulta reduz alguns riscos, mas não elimina a corrida posterior. Não pressupor gravação transacional em lote, garantia de idempotência entre recargas/abas, mudança de esquema, novo endpoint ou implementação específica antes dessa análise.

## Plano de testes e evidências necessárias

- Testes de domínio com relógio controlado: elegibilidade, data civil, limites, inválidas, vazio/nulo e ausência de geração automática de data.
- Testes de interface: seleção individual e múltipla, revisão, confirmação/cancelamento, validação, estados sem dados/erro e acesso por teclado.
- Testes com cliente fictício: apenas `entry_date` enviado; preservação de demais campos; erro, sucesso parcial e resultado indeterminado por item; duplo clique sem duplicar envio simultâneo; nenhum retry automático.
- Simulações de concorrência/contexto: atualização ou conclusão por outro editor, troca de contexto com gravação em voo, resposta atrasada, reload, segunda aba e consulta posterior antes de repetir. Distinguir limites testados de garantias não oferecidas.
- Testes de permissão com contas e dados fictícios; validar no Supabase real isolado somente quando autorizado. Build, testes unitários, cliente fictício ou esquema local não comprovam RLS, integração, persistência, concorrência nem implantação real.
- Registrar comandos e resultados quando a história for implementada/testada. No momento, nenhum teste de H22 foi executado e nenhum aceite foi obtido.

## Valor, riscos e limites de avaliação

Riscos principais: prazo escolhido incorretamente; data desatualizada por edição concorrente; sucesso parcial confundido com sucesso total; repetição após resultado desconhecido ou recarga; estado de interface antigo após troca de contexto; e confiança indevida em uma lista carregada que não é snapshot. A ausência de versão/transação global impede prometer consistência de lote ou impedir toda sobrescrita concorrente.

A estimativa **5,0/10** do diagnóstico é uma cobertura subjetiva local, não satisfação, qualidade de produção ou resultado medido. Documentar ou implementar esta história não autoriza aumentar a pontuação. Reavaliar apenas após validação de regras, evidência de testes pertinentes, aceite dos usuários e registro das limitações; Supabase real e métrica permanecem sem validação para H22.
