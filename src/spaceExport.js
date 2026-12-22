// Protótipo isolado: não faz download, não escreve e não substitui H10.
// As leituras são parciais, sem snapshot; RLS pode ocultar linhas.
const FORMAT = 'entre-nos-space-v2';
const PAGE_SIZE = 500;
const MAX_ROWS = 10000; // por coleção; exceder falha, nunca trunca
const MAX_CENTS = 9000000000000n;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const columns = {
  entries: 'id,space_id,area,kind,title,category,details,entry_date,amount_cents,done,created_by,created_at,finance_account_id',
  finance_accounts: 'id,space_id,name,type,institution,archived_at,created_by,created_at',
  suppliers: 'id,space_id,area,name,created_by,created_at',
  supplier_proposals: 'id,space_id,area,supplier_id,description,amount_cents,valid_until,created_by,created_at',
};

function fail(message) {
  throw new Error(`Exportação não confirmada: ${message}`);
}

function current(isCurrent) {
  let valid = false;
  try { valid = isCurrent() === true; } catch { /* Contexto não comprovado. */ }
  if (!valid) fail('contexto alterado.');
}

function id(value) {
  return typeof value === 'string' && UUID.test(value);
}

// Para H17, a data civil tem limites explícitos e calendário estrito.
function civilDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day >= 1 && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

// Datas legadas são texto proveniente de colunas PostgreSQL tipadas: conferir
// apenas forma e faixas básicas, sem recalcular calendário ou limites do banco.
function legacyDate(value) {
  if (typeof value !== 'string') return false;
  if (value === 'infinity' || value === '-infinity') return true;
  const match = /^(\d{4,})-(\d{2})-(\d{2})(?: BC)?$/.exec(value);
  return !!match && !/^0+$/.test(match[1])
    && +match[2] >= 1 && +match[2] <= 12 && +match[3] >= 1 && +match[3] <= 31;
}

function timestamp(value) {
  if (typeof value !== 'string') return false;
  if (value === 'infinity' || value === '-infinity') return true;
  const match = /^(\d{4,}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2}(?::\d{2})?)( BC)?$/.exec(value);
  if (!match || !legacyDate(match[1] + (match[6] || ''))
    || +match[2] > 23 || +match[3] > 59 || +match[4] > 59) return false;
  if (match[5] !== 'Z') {
    const [hour, minute, second = 0] = match[5].slice(1).split(':').map(Number);
    if (hour > 23 || minute > 59 || second > 59) return false;
  }
  return true;
}

function cents(value, allowZero) {
  if (value === null) return null;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) fail('centavos inválidos.');
    value = String(value);
  }
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)$/.test(value)
    || value.length > 13 || BigInt(value) > MAX_CENTS || (!allowZero && value === '0')) {
    fail('centavos inválidos.');
  }
  return value;
}

function text(value, maxLength, nonempty = false) {
  return typeof value === 'string' && Array.from(value).length <= maxLength
    && (!nonempty || value.trim().length > 0);
}

// PostgreSQL btrim(text) remove somente U+0020, não tab ou outros espaços.
function entryTitle(value) {
  if (typeof value !== 'string') return false;
  const length = Array.from(value.replace(/^ +| +$/g, '')).length;
  return length >= 1 && length <= 120;
}

function validate(row, table, spaceId) {
  if (!row || typeof row !== 'object' || Array.isArray(row)
    || !columns[table].split(',').every((key) => Object.hasOwn(row, key))
    || !id(row.id) || row.space_id !== spaceId || !id(row.created_by) || !timestamp(row.created_at)) {
    fail('registro ou coluna inválida.');
  }
  // Copiar somente o contrato conhecido evita incluir campos não previstos.
  const item = Object.fromEntries(columns[table].split(',').map((key) => [key, row[key]]));
  if (table === 'entries') {
    if (!['financas', 'casamento', 'apartamento', 'trabalho'].includes(item.area)
      || !['receita', 'despesa', 'tarefa', 'nota'].includes(item.kind)
      || !entryTitle(item.title) || !text(item.category, 80) || !text(item.details, 4000)
      || typeof item.done !== 'boolean'
      || !(item.entry_date === null || legacyDate(item.entry_date))
      || !(item.finance_account_id === null || id(item.finance_account_id))) fail('lançamento inválido.');
    item.amount_cents = cents(item.amount_cents, false);
    const financial = item.area === 'financas' && ['receita', 'despesa'].includes(item.kind);
    if ((!financial && !['tarefa', 'nota'].includes(item.kind))
      || (financial && (item.amount_cents === null || item.entry_date === null))
      || (!financial && (item.amount_cents !== null || item.finance_account_id !== null))) fail('lançamento incompatível.');
  } else if (table === 'finance_accounts') {
    if (!text(item.name, 120, true) || !['dinheiro', 'conta_corrente', 'poupanca'].includes(item.type)
      || !text(item.institution, 120) || !(item.archived_at === null || timestamp(item.archived_at))) fail('conta inválida.');
  } else {
    if (!['casamento', 'apartamento'].includes(item.area)) fail('área inválida.');
    if (table === 'suppliers') {
      if (!text(item.name, 120, true)) fail('fornecedor inválido.');
    } else {
      if (!id(item.supplier_id) || !text(item.description, 4000, true)
        || !(item.valid_until === null || civilDate(item.valid_until))) fail('proposta inválida.');
      item.amount_cents = cents(item.amount_cents, true);
    }
  }
  return item;
}

async function session(client, userId, isCurrent) {
  const result = await client.auth.getSession();
  current(isCurrent);
  const session = result?.data?.session;
  if (result?.error || session?.user?.id !== userId
    || typeof session.access_token !== 'string' || !session.access_token) fail('sessão ausente.');
  const verified = await client.auth.getUser();
  current(isCurrent);
  if (verified?.error || verified?.data?.user?.id !== userId) fail('autenticação não confirmada.');
  return session.access_token;
}

async function membership(client, spaceId, userId, isCurrent) {
  const result = await client.from('space_members').select('role')
    .eq('space_id', spaceId).eq('user_id', userId).maybeSingle();
  current(isCurrent);
  if (result?.error || !['owner', 'editor', 'viewer'].includes(result?.data?.role)) fail('associação não confirmada.');
  return result.data.role;
}

async function readPages(client, table, spaceId, isCurrent, maxRows) {
  const rows = [];
  let cursor = null;
  for (;;) {
    let query = client.from(table).select(columns[table]).eq('space_id', spaceId)
      .order('id', { ascending: true }).limit(PAGE_SIZE);
    if (cursor !== null) query = query.gt('id', cursor);
    const result = await query;
    current(isCurrent);
    if (result?.error || !Array.isArray(result?.data) || result.data.length > PAGE_SIZE) fail(`leitura de ${table} falhou.`);
    if (result.data.length === 0) return rows;
    for (const raw of result.data) {
      const row = validate(raw, table, spaceId);
      if (cursor !== null && row.id <= cursor) fail('cursor sem progresso.');
      cursor = row.id;
      rows.push(row);
      if (rows.length > maxRows) fail('limite de leitura excedido.');
    }
  }
}

function csvText(value) {
  let text = String(value ?? '');
  if (/^[\t\r\n]/.test(text) || /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function serialize(data) {
  const json = JSON.stringify(data, null, 2);
  const rows = [
    ['format', 'record_type', 'space_id', 'area', 'id', 'supplier_id', 'data_json'],
    [FORMAT, 'metadata', data.space_id, '', '', '', JSON.stringify({
      exported_at: data.exported_at, ...data.metadata,
    })],
  ];
  for (const [collection, type] of [
    ['entries', 'entry'], ['finance_accounts', 'finance_account'],
    ['suppliers', 'supplier'], ['supplier_proposals', 'supplier_proposal'],
  ]) {
    for (const row of data[collection]) {
      rows.push([FORMAT, type, row.space_id, row.area ?? '', row.id, row.supplier_id ?? '', JSON.stringify(row)]);
    }
  }
  return { json, csv: '\uFEFF' + rows.map((row) => row.map(csvText).join(';')).join('\r\n') };
}

// isCurrent deve incluir uma geração monotônica, inclusive em trocas A→B→A.
// A chamada não garante cancelamento de respostas em voo nem consistência transacional.
export async function exportSpace(client, { spaceId, userId, isCurrent, maxRows = MAX_ROWS } = {}) {
  if (!client || typeof client.from !== 'function' || typeof client.auth?.getSession !== 'function'
    || typeof client.auth?.getUser !== 'function' || !id(spaceId) || !id(userId)
    || typeof isCurrent !== 'function' || !Number.isInteger(maxRows) || maxRows < 0 || maxRows > MAX_ROWS) {
    fail('parâmetros inválidos.');
  }
  current(isCurrent);
  try {
    const token = await session(client, userId, isCurrent);
    const role = await membership(client, spaceId, userId, isCurrent);
    const data = {
      format: FORMAT,
      exported_at: new Date().toISOString(),
      space_id: spaceId,
      metadata: {
        scope: 'partial', snapshot: false, backup: false, restoration_guaranteed: false,
        completeness_guaranteed: false,
        warning: 'Exportação parcial sem snapshot; RLS pode ocultar registros. Não é backup nem garante restauração ou completude.',
      },
    };
    for (const table of Object.keys(columns)) data[table] = await readPages(client, table, spaceId, isCurrent, maxRows);
    const accounts = new Set(data.finance_accounts.map((row) => row.id));
    const suppliers = new Map(data.suppliers.map((row) => [row.id, row]));
    for (const entry of data.entries) {
      if (entry.finance_account_id !== null && !accounts.has(entry.finance_account_id)) fail('vínculo de conta não confirmado.');
    }
    for (const proposal of data.supplier_proposals) {
      if (suppliers.get(proposal.supplier_id)?.area !== proposal.area) fail('vínculo de fornecedor não confirmado.');
    }
    current(isCurrent);
    const result = serialize(data);
    current(isCurrent);
    if (await membership(client, spaceId, userId, isCurrent) !== role
      || await session(client, userId, isCurrent) !== token) fail('acesso alterado.');
    current(isCurrent);
    return result;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Exportação não confirmada:')) throw error;
    fail('erro de leitura, validação ou serialização.');
  }
}
