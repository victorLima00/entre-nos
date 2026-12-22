# H16 — Recuperar o acesso por e-mail

**Estado:** implementada e testada localmente com autenticação fictícia; ainda sem aceite nem validação no provedor real.

## História de negócio

Como pessoa cadastrada com e-mail e senha, quero solicitar um link de recuperação e escolher uma nova senha, para voltar a acessar meus espaços sem perder os registros existentes.

### MVA e valor

Solicitar a recuperação na tela de entrada e atualizar a própria senha após abrir um link válido. O aplicativo não promete a entrega do e-mail: ela depende do provedor configurado.

### Regra, automação e interface

- **Regra:** a troca de senha só é oferecida no contexto de recuperação; o link e sua validade são responsabilidade do provedor. A solicitação não confirma se o endereço informado possui conta.
- **Automação:** enviar a solicitação ao Supabase Auth e reconhecer o retorno de recuperação para permitir a atualização de senha, sem criar um novo espaço nem alterar dados de negócio.
- **Interface:** acesso ao fluxo a partir do login; identificação do e-mail, confirmação genérica, formulário de nova senha e mensagens acessíveis de erro ou sucesso.

### Critérios de aceite

1. Uma pessoa pode solicitar um link informando seu e-mail; a confirmação apresentada não revela se há cadastro.
2. Na volta por um link válido, a pessoa consegue informar e confirmar a nova senha e recebe retorno sobre o resultado.
3. Fora de uma sessão de recuperação, a tela não permite executar a alteração por engano.
4. Falhas e links inválidos ou expirados não são apresentados como sucesso e há orientação para tentar novamente.
5. O cancelamento e a atualização da tela não devem aplicar uma senha sem ação explícita da pessoa.
6. A recuperação não altera espaços, participantes ou lançamentos; nenhuma senha é registrada em logs ou documentação.

## História técnica

Integrar o fluxo do Supabase Auth sem adicionar armazenamento de credenciais ao aplicativo. Tratar os estados assíncronos do evento de recuperação, solicitação e atualização; limitar o retorno à origem configurada e documentar os ajustes necessários de URL e e-mail no Supabase. Sanitizar o feedback da solicitação para não distinguir contas existentes de inexistentes. Evitar tentativas silenciosas e apresentar erros sem expor credenciais.

### Validação

- Provedor de autenticação fictício: testes automatizados de solicitação, retorno, atualização, falhas, cancelamento e ausência de contexto de recuperação.
- Build local e navegador com dados fictícios: solicitação, retorno, atualização e erro de link inválido.
- **Pendente:** configurar as URLs permitidas e o envio de e-mail em ambiente isolado e testar link válido, expirado e já utilizado. Não houve teste no Supabase real.

### Dependências e limites

Requer configuração do Supabase Auth e entrega de e-mail. Não implementa recuperação de conta Google, autenticação multifator, recuperação de backups ou comprovação de posse de dados exportados. Um teste local não demonstra funcionamento de e-mail ou segurança em produção.
