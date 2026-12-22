# Diagnóstico, valor e evolução

## Contexto e diagnóstico

Diagnóstico estático e local; o usuário informou que configurou GitHub, Vercel e Supabase, mas as instalações e os acessos em produção não foram inspecionados ou validados. Não usar dados financeiros reais até testar permissões e restauração com contas e dados fictícios em ambiente separado.

| Perspectiva | Evidência inicial | Ação nesta rodada |
|---|---|---|
| QA | Apenas dois testes unitários; nenhuma verificação real de RLS, backup ou autenticação. | Testes de cálculo, busca, prazos, agrupamento e CSV; exercícios da interface com API local fictícia. Testes reais de RLS permanecem pendentes. |
| Desenvolvimento | A aplicação esperava `VITE_SUPABASE_ANON_KEY`, enquanto a configuração podia usar `VITE_SUPABASE_PUBLISHABLE_KEY`. Erros inesperados de autenticação podiam deixar a tela ocupada. | Aceitar a chave pública nova ou a antiga e exibir falhas. Chaves secretas não devem ser configuradas em variáveis `VITE_`; o código não as valida. |
| Liderança técnica | Uma única tela concentrava UI, dados e análises; não havia fronteira clara para cálculos. | Extrair cálculos puros e painéis por área; preservar esquema e API existentes. Isso é uma separação incremental, não uma arquitetura final. |
| Produto | Quatro áreas existiam como notas e tarefas, com poucos recursos específicos. | Dez histórias pequenas com MVA, critérios, automação, interface e limitações documentadas. Não equivalem à implementação integral dos requisitos. |
| Negócio | Não havia linha de base de valor nem forma de distinguir entregas de objetivos futuros. | Criar uma métrica de cobertura indicativa, auditar lacunas e não declarar atingida uma meta sem evidência. |

Outras correções: a tela não deve usar os registros carregados de outro espaço ou outra conta; edição é limpa ao trocar de espaço; erros de carregamento de espaços são exibidos. A autorização efetiva continua dependendo das políticas RLS no banco real.

## Valor para o usuário: referência de cobertura

Esta métrica é uma **estimativa subjetiva da cobertura de necessidades declaradas**, não um preço, economia financeira, satisfação medida ou garantia de uso seguro. Cada dimensão vale até 1 ponto: 0 ausente, 0,25 base genérica, 0,5 parcial, 0,75 ampla com lacunas, 1 fluxo básico atendido. Os mesmos pesos foram aplicados antes e depois; há incerteza alta porque não foi realizada validação com o usuário nem com produção.

| Dimensão | Antes | Após esta rodada | Evidência e lacunas |
|---|---:|---:|---|
| Registro manual e resumo financeiro | 1 | 1 | Receita/despesa manuais e resumo; não é saldo bancário. |
| Análise financeira | 0 | 0,5 | Categoria, comparação e dia; faltam orçamentos, projeções e metas. |
| Contas, cartões, benefícios e investimentos | 0 | 0 | Não implementados. |
| Importação e automação financeira | 0 | 0 | CSV/OFX/PDF, recorrências e bancos não implementados. |
| Casamento | 0,25 | 0,5 | Tarefas por etapa; sem fornecedores estruturados, convidados ou aprovações. |
| Apartamento | 0,25 | 0,5 | Tarefas por cômodo/etapa; sem cadastros imobiliários e contratos. |
| Trabalho | 0,25 | 0,5 | Tarefas por frente e prazos; sem Google Calendar. |
| Identidade e compartilhamento | 0,5 | 0,5 | Código existente para espaços e permissões; políticas não validadas em ambiente real. |
| Portabilidade e recuperação | 0,25 | 0,5 | JSON e CSV exportáveis; restauração e backup testado ausentes. |
| Localização e acompanhamento | 0,25 | 0,75 | Busca, filtros, progresso e prazos; sem lembretes ou notificações. |
| **Total estimado / 10** | **2,75** | **4,75** | **Meta de 8/10 não demonstrada nem alcançada por esta métrica.** |

### Reavaliação da evolução local seguinte

| Dimensão alterada | Pontuação anterior | Estimativa atual | Evidência e limites |
|---|---:|---:|---|
| Importação e automação financeira | 0 | 0,25 | Importação CSV específica com prévia e bloqueio limitado de duplicatas; sem conciliação, idempotência concorrente ou validação em produção. |
| Contas, cartões, benefícios e investimentos | 0 | 0 | Há cadastro e associação de contas experimentais no código, desativados por padrão e dependentes de migração não aplicada; cartões, benefícios e investimentos continuam ausentes. |

As demais dimensões permanecem iguais: **estimativa local de 5,0/10**, sujeita à aceitação dos usuários e sem validação do ambiente real. O calendário interno de registros melhora a navegação, mas não cobre a integração Google nem justifica, isoladamente, uma mudança de faixa. O número não mede satisfação real. A meta de 8/10 continua não atingida: exige funcionalidades mais profundas, testes de autorização e recuperação e aceitação dos usuários; não basta dividir funções pequenas em mais histórias.

O QA simulou com API fictícia a criação e o arquivamento de contas, a edição de lançamento com conta arquivada, a falha de leitura e a troca de espaço; nenhum defeito foi reproduzido na última versão testada. Também testou em PostgreSQL em memória regras de acesso e limites de associação. Esses testes não verificam o navegador, o Supabase real, concorrência nem restauração.

A recuperação de senha por e-mail foi implementada localmente e exercitada com autenticação fictícia e em navegador; o envio de e-mail, os links e a configuração do provedor real continuam sem validação. A dimensão de identidade permanece em 0,5 até existir evidência do fluxo implantado e de suas permissões.

A exportação manual de tarefas para calendário foi acrescentada às quatro áreas. A geração do arquivo foi verificada com dados fictícios, mas a importação em calendário externo não foi validada e não existe sincronização. Trabalho permanece em 0,5; a estimativa global continua em 5,0/10.

A fila transversal reúne tarefas pendentes carregadas das quatro áreas de um espaço e permite localizar o registro escolhido. Foram executados testes locais e um fluxo em navegador com dados fictícios; não há aceite de usuários nem validação do Supabase real. É uma melhoria de navegação sobre recursos de acompanhamento existentes, sem justificativa para alterar a faixa ou afirmar valor percebido. A estimativa permanece **5,0/10**.

A tendência de despesas acrescenta uma série dos seis meses até o mês selecionado, distinguindo lacunas de totais conhecidos. Há testes locais e um exercício em navegador com dados fictícios, mas não houve aceite do usuário; portanto, não há evidência suficiente para alterar a pontuação de análise financeira ou a estimativa global de **5,0/10**.

## Métrica de evolução e próximos ciclos

Reavaliar a tabela após cada ciclo com evidência por dimensão: teste automatizado, teste de interface, teste de permissão quando aplicável e aceitação dos usuários. Comparar a pontuação com a linha de base sem alterar pesos retroativamente. Acompanhar também taxa de sucesso das tarefas escolhidas, tempo de localização de um lançamento e quantidade de falhas de recuperação em testes; não há medições de uso reais ainda.

Novas necessidades identificadas: reconciliar registros importados sem duplicação; separar datas de compra, fatura e pagamento; guardar um backup restaurável; explicitar donos e responsabilidades; aprovação configurável dos dois; alertas de prazo; sincronização revogável de calendário; comparação estruturada de imóveis e fornecedores; registrar metas e projeções com premissas; e impedir inclusão de conteúdo corporativo indevido.

Prioridade proposta:

1. Isolamento e autorização: validar RLS com três contas fictícias e revogação; restaurar backup em ambiente separado.
2. Contas, benefícios e cartões com regras de não duplicação e reconciliação; importação com prévia e idempotência.
3. Projetos de casamento e apartamento: fornecedores, propostas, contratos, pendências, custos vinculados uma única vez e aprovações.
4. Trabalho: calendário interno, depois integração Google Calendar com consentimento e tratamento de conflito.
5. Orçamentos, metas e análises financeiras com premissas e limites explícitos.

## Histórias e MVA

As dez histórias estão em [historias/](historias/). Nesta documentação, MVA significa **mínimo valor agregado**: o menor resultado utilizável incluído na história. Cada arquivo apresenta história de negócio, regra, automação, layout, critérios, história técnica, testes e limite. São histórias locais implementadas em código, não substituem a aceitação de negócio ou implantação.

## Verificação desta rodada

- Testes automatizados de domínio e build local: consulte a saída da execução final.
- Navegador com API local fictícia: registro de despesa e agrupamento; busca sem alterar resumo; cadastro de tarefas e grupos em casamento, apartamento e trabalho; conclusão de tarefa e troca entre dois espaços. Nenhum dado pessoal foi usado.
- CSV: serialização e proteção básica contra fórmulas testadas no domínio; clique mostrou a mensagem de início, mas o navegador de teste não confirmou o evento de download.
- Não testados: banco Supabase real, políticas RLS, OAuth/SMTP, usuários e permissões reais, Vercel, recuperação de backups e acessibilidade completa.
- Não foram feitos push, publicação ou migração; as alterações dependem de entrega posterior pelo usuário.
