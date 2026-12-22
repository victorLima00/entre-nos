# Entre Nós

Organizador pessoal para finanças, casamento, apartamento e trabalho. A [visão e os requisitos](docs/visao-e-requisitos.md) registram o que foi discutido e as questões em aberto. O [diagnóstico e métrica de valor](docs/diagnostico-e-valor.md) apresenta lacunas e evidências; as dez histórias estão em [docs/historias](docs/historias/).

Os perfis QA, DEV, TechLead, Arquiteto, PO e BO e sua colaboração estão descritos em [docs/agentes.md](docs/agentes.md).

## Situação da primeira versão

O código inclui cadastro e login por e-mail/senha ou Google **após configurar os provedores**, espaços privados que podem ser compartilhados com leitura ou edição, e tarefas e notas nas quatro áreas. Em Finanças, permite registrar receitas e despesas manuais, importá-las por CSV em formato específico e analisar diferença mensal, categorias, comparação e datas. Cada área oferece busca, filtros, progresso, próximos prazos, calendário de registros e grupos de tarefas por categoria. Cada proprietário pode cancelar convites pendentes e remover participantes. A exportação produz JSON ou CSV não criptografado dos registros carregados do espaço; ainda não há restauração automática.

O convite é criado no aplicativo, **não é enviado por e-mail**: a pessoa deve criar uma conta com o e-mail convidado, confirmá-lo e aceitar o convite dentro do aplicativo. O acesso vale para **todas as áreas do espaço**. Para manter Trabalho privado, por exemplo, registre-o em um espaço separado que você não compartilhe. O acesso de leitura também permite exportar os registros que a pessoa pode ver.

O resumo financeiro é apenas a soma dos lançamentos manuais do mês no espaço selecionado. Não é saldo bancário nem patrimônio, não calcula dívidas, contas, cartão ou fatura, e depende dos dados informados. Não lança investimentos, transferências ou pagamentos automaticamente e não fornece recomendações de investimento.

A tendência de despesas compara seis meses terminados no mês selecionado, com valores e variações dos lançamentos carregados. Meses sem registros têm total desconhecido; o mês corrente pode incluir lançamentos futuros já registrados. A janela não está disponível quando o calendário suportado não contém os seis meses necessários. A análise não prevê gastos nem garante que os dados estejam completos. Veja [H21](docs/historias/21-tendencia-despesas.md).

**Ainda não disponíveis na versão padrão:** importação OFX/PDF ou CSV bancário arbitrário, recorrências, bancos/Open Finance, contas e cartões, parcelas, benefícios, investimentos, dívidas, metas, divisão de despesas, vínculos financeiros com projetos, fornecedores, convidados, anexos, aprovações, eventos próprios e Google Calendar. Notas e tarefas genéricas não substituem esses fluxos. O plano completo está na documentação.

A importação básica aceita apenas o formato e os limites apresentados na tela, não o CSV de exportação. Bloqueia duplicatas detectadas, mas pode bloquear gastos legítimos idênticos e não garante unicidade sob gravações concorrentes. Antes de repetir após erro de rede, confira o espaço: o resultado pode ser desconhecido. Veja [H14](docs/historias/14-importacao-csv-basica.md) e [H15](docs/historias/15-calendario-interno.md).

Em cada área é possível exportar manualmente um arquivo `.ics` das tarefas pendentes com data do espaço e área atuais, independentemente dos filtros. O arquivo não é criptografado e contém títulos, datas e identificadores; ao importá-lo, esses dados são compartilhados com o calendário escolhido. São eventos de dia inteiro, sem horário ou fuso; não há envio automático nem Google Calendar sincronizado. Alterações exigem nova exportação e reimportação, que pode gerar duplicatas. Datas inválidas ou sem fim exclusivo representável impedem a exportação inteira. A importação em calendário externo não foi validada nesta rodada. Veja [H18](docs/historias/18-exportacao-calendario.md).

A fila de pendências reúne as tarefas pendentes **carregadas** das quatro áreas do espaço atual, agrupadas por prazo, inclusive sem data. Ela abre o registro escolhido e avisa sobre descarte de alterações identificadas. Não envia lembretes, não sincroniza calendários nem garante que a leitura esteja completa; consulte [H20](docs/historias/20-pendencias-transversais.md).

Contas financeiras manuais são experimentais e **desativadas por padrão**. O código local inclui a migração aditiva [20261222090000_finance_accounts.sql](supabase/migrations/20261222090000_finance_accounts.sql), não aplicada ao seu Supabase. Antes de habilitar `VITE_ENABLE_FINANCE_ACCOUNTS=true`, valide a migração, RLS e recuperação em um projeto isolado, faça um backup restaurável e teste compatibilidade com os dados e clientes existentes. A aplicação da migração e a ativação no ambiente implantado não foram realizadas. Esse recurso não calcula saldos, não conecta a bancos e não associa contas à importação CSV. Em caso de resultado de escrita incerto, uma consulta pode ocorrer antes de a operação terminar; a trava local não protege contra repetição após recarga ou em outra aba.

Fornecedores e propostas para Casamento e Apartamento ainda não estão disponíveis: existe apenas uma base experimental local e sua [migração desativada](supabase/migrations/20261222093000_suppliers.sql), não aplicada ao Supabase. A interface e a exportação ainda precisam de integração e validação; consulte [H17](docs/historias/17-fornecedores-e-propostas.md). Não aplique a migração em produção nesta etapa.

**As alterações desta rodada não foram publicadas nem testadas com um Supabase real.** O esquema de permissões e os fluxos de compartilhamento precisam ser testados com contas e dados fictícios antes de cadastrar dados sensíveis. Um build e testes locais bem-sucedidos não demonstram que a implantação, o banco ou as políticas estão corretos.

## Antes de usar dados reais

1. Crie um projeto próprio no [Supabase](https://supabase.com/), no plano gratuito. Nunca compartilhe senha, chave secreta ou `service_role`.
2. Em **SQL Editor**, revise e execute o conteúdo de [supabase/schema.sql](supabase/schema.sql) **uma única vez em um projeto novo**. Ele cria tabelas, funções e políticas de acesso; não foi feito para ser reexecutado sobre dados existentes.
3. Mantenha a confirmação de e-mail habilitada. Sem e-mail confirmado não é possível criar espaços nem aceitar convites. O [SMTP padrão do Supabase](https://supabase.com/docs/guides/auth/auth-smtp) só envia para endereços autorizados da equipe e possui limites baixos. Para confirmar contas externas, configure um SMTP apropriado; verifique custos e limites antes de escolhê-lo. Não desative confirmação como atalho.
4. Copie `.env.example` para `.env.local` dentro do projeto e preencha com a URL e a chave **pública** (`VITE_SUPABASE_PUBLISHABLE_KEY`). A variável antiga `VITE_SUPABASE_ANON_KEY` também é aceita. Valores `VITE_` ficam visíveis no navegador. Jamais coloque nelas uma chave secreta ou `service_role`. Configure a variável pública correspondente também no build da Vercel.
5. Execute localmente:

   ```sh
   cd caminho/para/organizador-pessoal
   npm install --cache "$PWD/.npm-cache"
   npm run dev
   ```

   Abra o endereço local informado pelo Vite. Os comandos não exigem instalação global.
6. Configure a URL local e, depois, a URL de produção em **Authentication → URL Configuration** no Supabase. Para Google, configure o provedor no Supabase e um cliente OAuth no Google Cloud conforme a [documentação oficial](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). Guarde o segredo OAuth somente na configuração segura do provedor, nunca no projeto ou no chat. Login Google não é integração com Google Calendar.
7. Teste com dados fictícios: crie duas contas com e-mails confirmados, um espaço privado e um compartilhado; confirme que a outra conta não acessa o privado, que leitura não permite escrita, que edição permite escrita, e que o acesso deixa de funcionar após remoção. Teste também convites cancelados e tentativas de acesso por uma terceira conta. Até haver validação dessas políticas em um banco real, não use dados reais.

Para publicar, configure as duas variáveis públicas no ambiente de build da hospedagem, como [Vercel Hobby](https://vercel.com/docs/plans/hobby). O plano gratuito é para uso pessoal e tem limites. Configure também as URLs de redirecionamento no Supabase e no Google. Consulte [deploy de Vite](https://vercel.com/docs/frameworks/frontend/vite). O usuário informou que os serviços foram configurados, mas sua configuração não foi verificada nesta rodada.

## Recuperação de senha por e-mail

Na tela de entrada, use **Esqueci minha senha**. A resposta é genérica, independentemente da existência do endereço; erros de conexão são informados. Abra o link no e-mail para definir e confirmar a nova senha. O aplicativo só oferece a alteração após receber `PASSWORD_RECOVERY` do Supabase Auth e encerra a sessão local de recuperação ao concluir ou cancelar. Se o encerramento falhar, tente novamente na tela. A senha nunca deve ser incluída em links, exemplos ou registros.

Em **Authentication → URL Configuration**, configure a Site URL e permita em **Redirect URLs** a URL exata da aplicação usada para recuperação, incluindo o parâmetro `?recuperacao=1` (por exemplo, `http://localhost:5173/?recuperacao=1`; ajuste host, porta e caminho à implantação). Configure também o envio de e-mail e revise o template de recuperação para que o link use o redirecionamento configurado pelo Supabase. Links expiram e podem ser de uso único; solicite outro se necessário. As políticas de senha, limites de envio e entrega dependem do projeto Supabase e do provedor de e-mail.

O fluxo usa a configuração padrão de autenticação do cliente e depende do evento na abertura do link. Um marcador sem credenciais no armazenamento local mantém o bloqueio até o encerramento da sessão de recuperação. Se a página for recarregada durante a recuperação, encerre a sessão e solicite um novo link; uma sessão comum não habilita a troca de senha nesta tela. Cancelar ou concluir encerra a sessão local, inclusive se havia outra conta conectada no navegador. Se a conexão cair durante a atualização, o resultado pode ser desconhecido; tente entrar ou solicite outro link. Nenhuma configuração, entrega de e-mail ou recuperação foi validada nesta rodada com Supabase real ou em produção.

## Dados e limitações

- Serviços gratuitos podem mudar, limitar uso ou suspender projetos inativos. O [Supabase Free](https://supabase.com/pricing) não inclui backups automáticos. A disponibilidade e a preservação dos dados não são garantidas.
- Exporte periodicamente **cada espaço** após conferir o conteúdo e guarde cópias protegidas fora do aplicativo. JSON e CSV são texto legível e não incluem o cadastro de contas financeiras, usuários, convites ou permissões; ainda não há função para restaurá-los. A exportação inclui os registros carregados independentemente dos filtros da tela, mas não garante completude: permissões podem ocultar dados e alterações durante a leitura podem afetar o resultado. Isso não substitui um backup testado e restaurável do banco. Estabeleça e teste um procedimento de backup/restauração antes de depender do serviço.
- Uma pessoa com permissão de edição pode alterar e excluir registros do espaço inteiro. A exclusão não tem lixeira ou desfazer. Proprietários podem remover acesso, mas não podem recolher cópias ou capturas já feitas.
- Não registre dados confidenciais do trabalho sem autorização da organização. Não coloque credenciais bancárias no aplicativo.
- Os dados são enviados ao projeto Supabase configurado; o aplicativo não oferece criptografia de ponta a ponta. Verifique a política de privacidade dos serviços escolhidos.

## Verificação local

```sh
npm test
npm run build
```

Os testes automatizados atuais cobrem cálculos, filtros, CSV, calendário, regras de contas e o controlador de recuperação com autenticação fictícia; uma cópia local do esquema e da migração é testada em PostgreSQL em memória (PGlite), com contas fictícias e substituição da extensão `pgcrypto` pela função de UUID disponível no núcleo. A recuperação também foi exercitada em navegador com um serviço fictício local: solicitação, retorno, atualização e link inválido. Isso não substitui testes com Supabase real, entrega de e-mail, segurança, autorização ou recuperação de dados.
