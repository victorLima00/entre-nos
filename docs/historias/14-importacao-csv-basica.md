# H14 — Importar lançamentos financeiros sem conta

**Estado:** implementação local, ainda sem validação do Supabase real ou aceite de negócio. É uma fatia anterior e diferente da H12, que continua proposta e depende de contas.

**Negócio:** Como pessoa que organiza as finanças, quero selecionar e revisar lançamentos em CSV para reduzir a digitação manual.

**MVA:** importar entradas de receita ou despesa selecionadas para o espaço atual, sem associação a uma conta.

**Regra:** CSV UTF-8, no máximo 512 KiB e 500 registros, com cabeçalho `data;tipo;titulo;categoria;valor` ou separado por vírgulas. A data aceita ISO ou DD/MM/AAAA, o tipo é `receita` ou `despesa` e o valor usa formato brasileiro positivo. Qualquer linha inválida bloqueia a confirmação. O arquivo não é o mesmo formato do CSV de exportação H10.

**Automação:** validar campos e identificar duplicatas com os mesmos data, tipo, título, categoria e centavos no espaço atual ou em linhas anteriores do arquivo. O sistema bloqueia duplicatas detectadas, inclusive gastos genuínos idênticos; o usuário pode cadastrar esses gastos manualmente. Os campos são comparados com distinção de maiúsculas e acentos. Não há garantia de detecção em gravações simultâneas ou quando os dados mudam durante a paginação.

**Interface:** informar formato, limites e espaço escolhido; selecionar arquivo, revisar linhas e erros, selecionar entradas e confirmar explicitamente. A prévia é restrita ao usuário e ao espaço selecionados. Em caso de resposta incerta, conferir registros antes de repetir.

**Critérios:** nenhuma gravação antes da confirmação; linhas inválidas ou duplicatas detectadas não são gravadas; a importação não altera registros existentes; a lista é consultada novamente antes da gravação; somente membros autorizados podem gravar segundo RLS.

**História técnica:** parser e deduplicação em `src/csvImport.js`, interface em `src/CsvImport.jsx`, gravação e releitura em `src/main.jsx`. Um lote é enviado para `entries`; concorrência, falha de rede e estado de produção exigem validação adicional. Não há alteração de schema.

**Limite:** não há vínculo com conta, CSV bancário arbitrário, restauração, OFX/PDF, importação do CSV exportado, garantia de unicidade sob concorrência ou reconciliação bancária.
