# Visão e requisitos

Documento inicial baseado na conversa. As funcionalidades planejadas abaixo não são uma promessa de que já estão implementadas: consulte o README para o estado real. Não há necessidade de registrar valores pessoais neste documento.

O [diagnóstico e a métrica de valor](diagnostico-e-valor.md) registram a cobertura atual e suas limitações; as histórias implementadas em código estão em [historias/](historias/).

## Objetivo

Organizar finanças, casamento, apartamento e trabalho, com dados persistidos online, contas individuais e compartilhamento selecionável. A aplicação deve apoiar decisões, não substituir aconselhamento financeiro individual.

## Princípios

- Gratuito para uso pessoal, reconhecendo limites e risco de interrupção dos serviços.
- Dados privados por padrão; compartilhamento explícito por espaço e permissões de leitura ou edição.
- Evitar registrar dados confidenciais da empresa em serviços pessoais sem autorização.
- Não solicitar senhas bancárias. Conexão bancária é uma etapa posterior.
- Dados financeiros não devem ser incluídos em exemplos, repositórios ou documentação.
- Relatórios mostram cálculos e limitações; não prometem retornos nem recomendam produtos automaticamente.

## Finanças

O usuário é CLT, recebe VR/VA e deseja compreender receitas, despesas fixas e variáveis, patrimônio, desperdícios e oportunidades de economia e renda passiva.

### Fluxos desejados

1. Registrar receitas, despesas, benefícios, transferências, saldos e rendimentos.
2. Organizar contas bancárias, dinheiro, cartões, VR/VA, investimentos, dívidas e metas.
3. Projetar compromissos e recorrências; registrar compras parceladas e consolidar por fatura.
4. Importar CSV, OFX e PDF com prévia, escolha de conta, revisão, detecção de duplicatas e confirmação. PDF depende do layout e não deve ser interpretado como universal.
5. Comparar períodos e categorias, acompanhar orçamentos, projeções, reserva e evolução de patrimônio.
6. Vincular uma despesa de casamento ou apartamento a finanças uma única vez.
7. Em dados compartilhados, registrar quem pagou e como dividir. Dados privados permanecem inacessíveis à outra conta.
8. Acompanhar investimentos por saldo, aportes, rendimentos, tipo, vencimento e liquidez. Comparações devem explicitar risco, custos, impostos, prazos e ausência de garantia.

### Regras a definir antes de implementar os cálculos completos

- Separar a data da compra, a competência da fatura e o pagamento da fatura. Pagamento da fatura e transferências entre contas não são novas despesas.
- Definir se valores previstos entram em cada visualização, como tratar estornos e como reconciliar saldos.
- VR/VA têm saldos próprios e restrições: não somá-los automaticamente ao saldo bancário disponível.
- Divisões de despesas não equivalem automaticamente a pagamentos realizados entre pessoas.
- Projeções dependem de premissas explícitas; investimentos variam de preço e retorno passado não garante retorno futuro.
- Despesas fixas, categorias e metas devem ser configuráveis, não impostas.

## Casamento

O casal escolhe prioridades. Organizar orçamento, locais e visitas, fornecedores, contratos, convidados e confirmações, tarefas, cerimônia, recepção, cronograma, documentos e inspirações.

Para cada fornecedor ou local: comparar propostas, itens incluídos/excluídos, contatos, negociação, contrato, custos, parcelas, vencimentos e pendências. Tarefas podem ser assumidas voluntariamente; decisões podem exigir aprovação dos dois. Despesas devem poder ser vinculadas a finanças sem duplicação.

Questões ainda abertas: estrutura da lista de convidados, acompanhamento de confirmações, anexos e armazenamento, fluxo de aprovação e regras para alterações após aprovação.

## Apartamento

Cobrir busca, comparação de imóveis, compra ou aluguel, documentação, financiamento, reforma, prestadores, cômodos, mobília, compras, entregas, garantias, manutenção e contas recorrentes. Compartilhamento, tarefas voluntárias e aprovações configuráveis seguem os mesmos princípios de casamento.

Questões ainda abertas: critérios de comparação, tipos de financiamento, dados contratuais e frequência das manutenções. Não substituir avaliações jurídicas, técnicas ou financeiras.

## Trabalho

Projetos, tarefas e prioridades, reuniões, metas de carreira, estudos, hábitos, notas pessoais e ausências. Privado por padrão, com compartilhamento opcional. Integração desejada com Google Calendar: o calendário interno deve continuar utilizável sem autorização externa.

Questões ainda abertas: sincronização de uma ou duas vias, tratamento de conflitos e revogações, quais calendários serão acessados e políticas do empregador. Não guardar conteúdo confidencial corporativo sem autorização.

## Compartilhamento e identidade

- Cada pessoa tem uma conta. Áreas privadas e compartilhadas devem ser separadas.
- Convidar uma pessoa específica e escolher acesso apenas para leitura ou também para edição. Retirar o acesso deve impedir novas consultas imediatamente.
- Login desejado por e-mail/senha e Google; dependem de configuração no provedor de autenticação.
- Um convite não é uma confirmação de consentimento, de aceite ou de aprovação de uma decisão.
- Os níveis e a granularidade acima devem ser validados com o comportamento efetivamente entregue.

## Referências

- [Banco Central — educação financeira e planejamento de consumo](https://www.bcb.gov.br/content/cidadaniafinanceira/documentos_cidadania/Cuidando_do_seu_dinheiro_Gestao_de_Financas_Pessoais/v4_modulo_4_caderno_educacao_financeira_430206_2026.pdf): organização, reserva e planejamento. Não é uma comprovação de eficácia específica deste aplicativo.
- [Portal do Investidor — introdução aos investimentos](https://www.gov.br/investidor/pt-br/educacional/programa-bem-estar-financeiro/programa-bem-estar-financeiro-arquivos/apostila-06.pdf/@@display-file/file): objetivos, risco, liquidez e diversificação.
- [Open Finance Brasil — como participar](https://openfinancebrasil.org.br/como-participar/): participação direta requer instituição autorizada. Eventual integração via terceiro depende de custos, disponibilidade e consentimento.
- [Supabase — preços e limites](https://supabase.com/pricing): confira os limites atuais; o plano gratuito pode pausar projetos inativos e não inclui backups automáticos.
- [Vercel — plano Hobby](https://vercel.com/docs/plans/hobby): hospedagem gratuita pessoal sujeita a limites.

Estas fontes orientam princípios gerais. Ainda faltam pesquisas e validação para justificar recomendações específicas de cada área e medir se os fluxos efetivamente melhoram resultados.
