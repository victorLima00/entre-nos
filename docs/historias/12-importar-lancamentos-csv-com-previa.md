# H12 — Importar lançamentos CSV com prévia e deduplicação

**Negócio:** Como pessoa que mantém registros financeiros, quero revisar um CSV antes de importar seus lançamentos para uma conta manual, para reduzir digitação e evitar inserir registros repetidos sem perder controle sobre o que será gravado.

**Valor esperado:** reaproveitar dados tabulares sob decisão explícita da pessoa, com erros detectáveis antes da gravação; não automatizar acesso à conta bancária.

**MVA (mínimo valor agregado):** escolher uma conta manual ativa, carregar um CSV no formato documentado, conferir prévia e avisos de duplicidade, corrigir o arquivo se houver linhas inválidas e confirmar uma única vez a inclusão das linhas válidas e selecionadas.

**Fatos e dependências:** importação CSV não existe; H11 introduz contas manuais e é pré-requisito. A exportação atual (H10) produz todos os registros do espaço, não um extrato neste formato, e não há restauração automática. O diagnóstico prioriza recuperação e não validou autorização real/RLS.

**Formato e regras de negócio propostas — requerem confirmação do PO:**
- Nesta fatia, aceitar somente CSV UTF-8 com cabeçalho e colunas `date,description,type,amount,category`. `date` usa `AAAA-MM-DD`; `type` é `income` ou `expense`; `amount` é positivo, decimal com ponto e até duas casas, sem separador de milhar; `category` pode ficar vazia. Delimitador é vírgula e campos com vírgula/aspas seguem escape CSV. Não inferir cabeçalhos, moeda, sinal ou formato regional.
- Importar para uma única conta ativa escolhida pela pessoa. O lançamento fica no espaço/conta escolhidos; não inferir conta, competência de fatura ou pagamento.
- Cada linha deve ter data civil válida, descrição não vazia, tipo permitido e valor positivo representável em centavos. Categoria é opcional. Não aceitar linhas inválidas silenciosamente nem converter valores ambíguos.
- Antes da confirmação, exibir a prévia e não criar lançamentos. Um arquivo com linhas inválidas não pode ser confirmado parcialmente nesta fatia; corrigir e selecionar o arquivo novamente.
- Marcar como possível duplicata uma linha que coincida com lançamento existente da mesma conta e com data, tipo, valor e descrição normalizada (ignorar maiúsculas/minúsculas, espaços repetidos e espaços nas pontas), ou com linha anterior do mesmo arquivo. É um alerta heurístico, não prova de duplicação.
- Possíveis duplicatas começam desmarcadas e não são importadas por padrão. A pessoa pode incluí-las explicitamente após revisão; o sistema não apaga nem altera lançamentos existentes. A reimportação deve sinalizar novamente os registros coincidentes, não afirmar que toda duplicata foi detectada.
- Na confirmação, apenas linhas válidas selecionadas são incluídas; nunca importar silenciosamente linhas inválidas ou não selecionadas. Falha antes da conclusão não deve deixar uma importação parcial sem informar quais linhas foram gravadas; a semântica de atomicidade precisa ser definida tecnicamente antes da entrega.
- Não guardar arquivo/linhas de prévia em logs ou usar conteúdo real para telemetria. Respeitar o acesso ao espaço já selecionado; não criar uma nova modalidade de compartilhamento.

**Automação:** validar estrutura, campos e valores; indicar linha e motivo para cada erro; comparar linhas com lançamentos da conta escolhida e entre si; manter duplicatas desmarcadas por padrão; recalcular o resumo somente a partir dos lançamentos efetivamente confirmados. Não buscar dados em bancos, não interpretar OFX/PDF e não criar regras de cartão, VR/VA ou investimento.

**Interface:** controle para selecionar arquivo e conta; indicação explícita do formato aceito; prévia tabular com linha, data, descrição, tipo, valor, categoria, seleção e estado (válida, erro ou possível duplicata); resumo das quantidades válidas, inválidas e sinalizadas; ação de confirmar desabilitada se houver erro ou nenhuma linha selecionada; confirmação final com conta e quantidade; resultado de sucesso/falha sem declarar que dados foram gravados quando a confirmação não foi recebida. Não exibir o conteúdo do arquivo fora desta revisão.

**Critérios de aceite verificáveis:**
1. Um CSV no formato documentado mostra a prévia com campos correspondentes, converte `12.34` para doze reais e trinta e quatro centavos e não grava nenhum registro antes da confirmação.
2. Cabeçalho ausente/incorreto, arquivo vazio ou ilegível, codificação não suportada, data inválida, tipo desconhecido, descrição vazia, valor zero/negativo, mais de duas casas ou valor ambíguo bloqueiam a confirmação e indicam linha e motivo; nenhum lançamento é criado.
3. Vírgulas e aspas escapadas em descrição/categoria são exibidas como texto fiel. Categoria vazia permanece sem categoria; linhas não são deslocadas por campos citados.
4. Uma linha coincidente nos campos definidos com lançamento existente na mesma conta aparece como possível duplicata e começa desmarcada; permanece sem importação se não for selecionada. Se a pessoa a selecionar explicitamente, somente então é incluída, sem substituir o registro existente.
5. Linhas repetidas no próprio arquivo são sinalizadas a partir da primeira ocorrência e desmarcadas por padrão; as outras linhas válidas não são duplicadas automaticamente. Reimportar um arquivo já confirmado apresenta os candidatos novamente.
6. Arquivo com ao menos uma linha inválida não permite importação parcial; após correção e nova prévia, a confirmação inclui somente as linhas válidas selecionadas.
7. Conta arquivada, conta inexistente ou espaço sem permissão não permite confirmar e não grava lançamentos. A conta ativa selecionada aparece na revisão final.
8. Ao confirmar, o resultado só é mostrado como sucesso após confirmação da gravação; em falha ou resposta inconclusiva, informar que o estado não foi confirmado e orientar a pessoa a revisar os registros antes de repetir, para reduzir duplicação por nova tentativa.
9. Limite de tamanho/quantidade de linhas ainda a definir pela análise técnica: ao exceder o limite acordado, mostrar erro compreensível e não gravar nenhuma linha. O limite e o comportamento de falha/atomicidade devem ser registrados antes do aceite final.

**Questões para PO e dependências:** confirmar o formato canônico e se vale disponibilizar modelo baixável; se campos/valores em padrão brasileiro ou cabeçalhos de exportação próprios devem ser suportados; se devem ser aceitos BOM, cabeçalhos em ordem diferente, colunas extras ou linhas em branco; como validar valores de categoria; se linhas com erro bloqueiam o arquivo inteiro; e se uma pessoa deve poder incluir candidato duplicado deliberadamente. H11 precede esta história. Arquiteto/TechLead devem decidir limite aceitável, processamento, validação atualizada no momento da gravação, atomicidade e tratamento seguro de confirmação inconclusiva sem assumir detalhes de implementação nesta história. Validar restauração de backup e permissões RLS com dados fictícios antes de importar dados reais.

**Limite:** importação manual, de um arquivo e uma conta por operação, no formato delimitado acima. Não suporta CSV arbitrário de banco, OFX, PDF, sincronização, credenciais bancárias, cartões/faturas, VR/VA, investimentos, transferências, conciliação, exportação H10 como fonte garantida, nem recuperação de arquivo ou restauração do banco.
