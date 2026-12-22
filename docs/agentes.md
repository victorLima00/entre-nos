# Perfis de trabalho

Os perfis de `.github/agents/` são instruções de agentes para este workspace no Copilot. Cada um pode ser selecionado individualmente ou solicitado como subagente quando o ambiente oferecer essa opção.

## Fluxo sugerido

1. **PO** diagnostica necessidades e regras de negócio.
2. **BO** escreve histórias de negócio e seus critérios.
3. **Arquiteto** define e justifica a abordagem técnica.
4. **TechLead** combina a história e as decisões de arquitetura em uma história técnica.
5. **DEV** implementa e executa as verificações pertinentes.
6. **QA** testa e encaminha defeitos; o DEV corrige e o QA revalida.

O fluxo é adaptável: uma correção pequena não precisa passar por todas as etapas. A comunicação pode ocorrer por delegação disponível ou pela conversa principal, que transmite os artefatos e resultados. Um agente não deve alegar que consultou outro sem evidência. A criação dos arquivos não inicia agentes, não garante execução automática nem ativa comunicação contínua. A disponibilidade de delegação depende do cliente e da sessão.

Para experimentar, inicie uma conversa no workspace e selecione o perfil desejado no seletor de agentes. Também é possível pedir ao agente principal que delegue uma tarefa delimitada a um dos perfis; confira na conversa se a delegação realmente ocorreu. Caso não apareçam, abra **Chat: Open Customizations** e verifique a aba **Agents** ou inicie uma nova sessão. As definições e seus cabeçalhos foram validados, mas a descoberta pelo cliente e a colaboração em execução ainda precisam ser verificadas.

## Regras compartilhadas

- Preserve dados, permissões e alterações existentes; não use dados pessoais em testes ou exemplos.
- Não leia, revele, registre ou envie credenciais; não envie código ou dados pessoais do projeto a serviços externos.
- Prefira dados e serviços fictícios nos testes. Não altere banco, serviços ou dados de produção sem autorização.
- Não faça push ou publicação. Commits locais somente quando o usuário solicitar.
- Registre fatos, hipóteses e pendências separadamente. Informe o que foi testado e o que não foi.
- As histórias ficam em `docs/historias/`; preserve o histórico e não apresente implementação parcial como concluída.
- O QA recebe ferramentas de edição para manter testes; a restrição a arquivos de teste é uma instrução, não uma barreira técnica de permissão.
