# H11 — Organizar lançamentos em contas financeiras manuais

**Estado:** implementação local experimental, desativada por padrão; depende da migração separada e ainda não foi validada no Supabase real. As regras abaixo são hipóteses para avaliação, não aceite de negócio.

**Negócio:** Como pessoa que registra receitas e despesas manualmente, quero cadastrar contas à vista e associar lançamentos a elas para saber a que conta cada registro se refere, sem fornecer credenciais nem depender de conexão bancária.

**Valor esperado:** dar contexto aos lançamentos manuais e preparar um destino explícito para a importação CSV, sem sugerir que o aplicativo conhece o saldo real da instituição.

**MVA (mínimo valor agregado):** cadastrar, consultar, renomear e arquivar contas manuais do espaço selecionado; associar novas receitas e despesas manuais a uma conta ou deixá-las “Sem conta”. Registros existentes continuam disponíveis como “Sem conta”, sem associação presumida.

**Fatos do diagnóstico:** hoje há receitas e despesas manuais, mas não contas; o resumo soma lançamentos e não representa saldo bancário. A autorização real por espaço/RLS não foi validada em Supabase. O diagnóstico prioriza recuperação antes de ampliar o uso de dados financeiros.

**Regras de negócio propostas — requerem confirmação do PO:**
- Esta fatia contempla somente dinheiro, conta corrente e poupança, em BRL. Cartões, faturas, limites, VR/VA, investimentos, dívidas, transferências e integração bancária ficam fora.
- Nome é obrigatório; tipo é obrigatório; instituição é opcional. Nome e tipo descrevem uma referência criada pela pessoa, não uma instituição verificada.
- A conta pertence ao espaço selecionado e herda as permissões já aplicáveis ao espaço; não há compartilhamento ou permissão por conta nesta fatia.
- Arquivar preserva histórico e impede novos lançamentos/importações para aquela conta. Não excluir fisicamente uma conta que tenha lançamentos; conta sem lançamentos também pode ser arquivada.
- Associação de conta não altera o total de receitas/despesas existentes. O total continua baseado nos lançamentos, sem somar “saldo de conta” nem contar o mesmo lançamento duas vezes.
- Não calcular nem exibir saldo disponível, saldo bancário ou patrimônio: não há saldo inicial, reconciliação, transferência ou confirmação de completude definidos.

**Automação:** validar campos obrigatórios e tipo suportado; reter a associação ao editar um lançamento; impedir novo uso de conta arquivada; manter lançamentos antigos sem conta; respeitar o espaço selecionado e as permissões existentes. A aplicação não consulta bancos nem completa dados automaticamente.

**Interface:** lista de contas com nome, tipo e estado (ativa/arquivada); formulário de cadastro/edição; ação de arquivar com confirmação; seletor opcional “Sem conta” no cadastro/edição de receita ou despesa; mensagens claras de validação, falha e lista vazia. Não mostrar saldo ou selo que implique sincronização.

**Critérios de aceite verificáveis:**
1. Dado um espaço autorizado, ao cadastrar nome e tipo suportados, a conta aparece na lista daquele espaço; nome vazio ou tipo não suportado impede salvar e explica o erro.
2. Instituição vazia é aceita; nome com espaços nas extremidades é apresentado sem esses espaços. Nome repetido não deve mesclar contas automaticamente; o PO deve definir se repetição é permitida ou apenas advertida antes da especificação técnica final.
3. Ao criar ou editar receita/despesa, a pessoa pode escolher conta ativa ou “Sem conta”; a conta escolhida permanece vinculada ao registro após salvar e reabrir.
4. Lançamentos preexistentes continuam visíveis como “Sem conta”; a criação de contas não altera valores, categorias ou totais históricos.
5. Ao renomear uma conta ativa, a lista e os lançamentos associados passam a mostrar o novo nome, sem criar uma segunda conta nem alterar valores ou vínculos. Se houver regra aprovada para contas arquivadas, aplicar a mesma regra de edição e testá-la.
6. Ao arquivar uma conta, ela deixa de ser opção para novos lançamentos, mas a conta e seus lançamentos associados permanecem consultáveis. Uma tentativa de associar novo lançamento à conta arquivada é recusada com explicação.
7. Uma pessoa sem acesso ao espaço não pode consultar nem alterar suas contas; uma pessoa com leitura não pode cadastrar, renomear, editar ou arquivar; erros de autorização não devem ser apresentados como sucesso. Validar isto com contas fictícias e políticas reais antes de dados pessoais.
8. Uma falha ao salvar mantém os dados digitados recuperáveis durante a tentativa, informa que a operação não foi confirmada e não duplica a conta automaticamente ao repetir a ação.

**Dependências e questões abertas:** H12 depende de uma conta ativa para importar. PO deve confirmar se estes três tipos e BRL são suficientes, se nomes duplicados são aceitos/advertidos, qual limite do nome e como tratar edição de lançamentos vinculados a conta arquivada, e se/como saldo inicial, transferências e conciliação entram em fatia posterior. Recuperação restaurável e validação de RLS são pendências prioritárias do diagnóstico; esta história não as resolve. Até existir recuperação testada e autorização validada, não tratar o cadastro como pronto para dados financeiros sensíveis.

**Limite:** catálogo manual e vínculo organizacional apenas; não oferece extrato, saldo real, movimentação entre contas, conciliação, alertas, cartão, benefícios, investimentos ou conexão com instituição financeira.
