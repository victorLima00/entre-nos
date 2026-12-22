import { validateCivilDate, validateProposal, validateSupplier } from './suppliers.js';

// Não integrar nem liberar escritas até existir coordenação segura após reinício.
const SUPPLIERS_INTEGRATION_BLOCKED = true;
const PAGE_SIZE = 500;
// Limite explícito por entidade: uma leitura maior falha, nunca retorna prefixo.
export const SUPPLIERS_READ_LIMIT = 100000;
const MAX_CENTS = 9000000000000;
const SUPPLIER_COLUMNS = 'id,space_id,area,name,created_by,created_at';
const PROPOSAL_COLUMNS = 'id,space_id,area,supplier_id,description,amount_cents,valid_until,created_by,created_at';
// O token não é exposto ao componente nem persistido.
const bindings = new WeakMap();

function failure(kind) {
  const error = new Error(kind === 'rejected' ? 'Operação recusada.' : 'Resultado desconhecido.');
  error.kind = kind;
  return error;
}

function context(client, ctx) {
  if (!client || typeof client.from !== 'function' || !ctx?.spaceId || !ctx.userId
    || !['casamento', 'apartamento'].includes(ctx.area)) throw failure('rejected');
}

// Números PostgREST só são convertidos depois de garantir representação exata.
export function normalizeProposalCents(value) {
  if (value === null) return null;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_CENTS || Object.is(value, -0)) {
      throw new Error('Centavos inválidos.');
    }
    return String(value);
  }
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)$/.test(value)
    || BigInt(value) > BigInt(MAX_CENTS)) throw new Error('Centavos inválidos.');
  return value;
}

async function session(client, userId) {
  if (typeof client.auth?.getSession !== 'function') throw new Error('Sessão não confirmada.');
  const result = await client.auth.getSession();
  const current = result?.data?.session;
  if (result?.error || current?.user?.id !== userId || typeof current?.access_token !== 'string'
    || !current.access_token) throw new Error('Sessão não confirmada.');
  return current.access_token;
}

async function membership(client, ctx) {
  const result = await client.from('space_members').select('role')
    .eq('space_id', ctx.spaceId).eq('user_id', ctx.userId).maybeSingle();
  if (result?.error || !['owner', 'editor', 'viewer'].includes(result?.data?.role)) {
    throw new Error('Acesso não confirmado.');
  }
  return result.data.role;
}

async function pages(client, table, columns, ctx) {
  const rows = [];
  let cursor = null;
  for (;;) {
    let query = client.from(table).select(columns).eq('space_id', ctx.spaceId)
      .eq('area', ctx.area).order('id', { ascending: true }).limit(PAGE_SIZE);
    if (cursor !== null) query = query.gt('id', cursor);
    const result = await query;
    if (result?.error || !Array.isArray(result?.data)) throw new Error('Leitura não confirmada.');
    if (!result.data.length) return rows;
    for (const row of result.data) {
      if (!row || typeof row.id !== 'string' || !row.id || (cursor !== null && row.id <= cursor)
        || row.space_id !== ctx.spaceId || row.area !== ctx.area) throw new Error('Página inválida.');
      cursor = row.id;
      rows.push(row);
      if (rows.length > SUPPLIERS_READ_LIMIT) {
        const error = new Error('Limite de leitura excedido.');
        error.kind = 'limit';
        throw error;
      }
    }
  }
}

export async function loadSuppliers(client, ctx) {
  context(client, ctx);
  const token = await session(client, ctx.userId);
  const role = await membership(client, ctx);
  const suppliers = await pages(client, 'suppliers', SUPPLIER_COLUMNS, ctx);
  const proposalRows = await pages(client, 'supplier_proposals', PROPOSAL_COLUMNS, ctx);
  const ids = new Set();
  for (const supplier of suppliers) {
    if (validateSupplier({ area: ctx.area, name: supplier.name }).name !== supplier.name) {
      throw new Error('Fornecedor inválido.');
    }
    ids.add(supplier.id);
  }
  const proposals = proposalRows.map((proposal) => {
    if (!ids.has(proposal.supplier_id)) throw new Error('Vínculo não confirmado.');
    const amount_cents = normalizeProposalCents(proposal.amount_cents);
    const valid_until = validateCivilDate(proposal.valid_until);
    if (valid_until !== proposal.valid_until) throw new Error('Data inválida.');
    const amount = amount_cents === null ? '' : `${amount_cents.padStart(3, '0').slice(0, -2)},${amount_cents.padStart(3, '0').slice(-2)}`;
    const fields = validateProposal({ description: proposal.description, amount, validUntil: valid_until });
    if (fields.description !== proposal.description || fields.amount_cents !== amount_cents) throw new Error('Proposta inválida.');
    return { ...proposal, amount_cents };
  });
  if (await membership(client, ctx) !== role || await session(client, ctx.userId) !== token) {
    throw new Error('Acesso mudou durante leitura.');
  }
  const sessionBinding = Object.freeze({});
  bindings.set(sessionBinding, { client, spaceId: ctx.spaceId, userId: ctx.userId, area: ctx.area, token });
  return { role, suppliers, proposals, sessionBinding };
}

// Apenas erros PostgreSQL que comprovam rejeição são tratados como rejeição.
// Timeout, falha de transporte, 5xx e resposta incompleta permanecem ambíguos.
function rejected(result) {
  const code = result?.error?.code;
  return typeof code === 'string' && /^(?:22|23)[0-9A-Z]{3}$|^42501$/.test(code)
    && (result.status === undefined || [400, 401, 403, 409, 422].includes(result.status));
}

async function write(client, ctx, buildQuery, expectedId) {
  if (SUPPLIERS_INTEGRATION_BLOCKED) throw failure('rejected');
  const binding = ctx.binding && bindings.get(ctx.binding);
  if (!binding || binding.client !== client || binding.spaceId !== ctx.spaceId
    || binding.userId !== ctx.userId || binding.area !== ctx.area) throw failure('rejected');
  // A conferência ocorre antes de construir a escrita; a requisição também
  // fixa o bearer, pois a sessão pode mudar depois desta verificação.
  let token;
  try { token = await session(client, ctx.userId); } catch { throw failure('rejected'); }
  if (token !== binding.token) throw failure('rejected');
  let query;
  try {
    query = buildQuery().select('id,space_id,area');
    if (typeof query.setHeader !== 'function') throw new Error('Transporte incompatível.');
    query = query.setHeader('Authorization', `Bearer ${token}`);
  } catch { throw failure('rejected'); }
  // Uma troca ocorrida durante a montagem também deve falhar antes do envio.
  try {
    if (await session(client, ctx.userId) !== token) throw new Error('Sessão mudou.');
  } catch { throw failure('rejected'); }
  let result;
  try { result = await query; } catch { throw failure('uncertain'); }
  if (result?.error) throw failure(rejected(result) ? 'rejected' : 'uncertain');
  if (!Array.isArray(result?.data) || result.data.length !== 1) throw failure('uncertain');
  const row = result.data[0];
  if (!row || typeof row.id !== 'string' || !row.id || (expectedId && row.id !== expectedId)
    || row.space_id !== ctx.spaceId || row.area !== ctx.area) throw failure('uncertain');
  return row;
}

function validateId(id) {
  if (typeof id !== 'string' || !id) throw failure('rejected');
}

function fieldsOrReject(fn) {
  try { return fn(); } catch { throw failure('rejected'); }
}

export function createSupplier(client, ctx, draft) {
  context(client, ctx);
  const { name } = fieldsOrReject(() => validateSupplier({ area: ctx.area, name: draft?.name }));
  return write(client, ctx, () => client.from('suppliers').insert({ space_id: ctx.spaceId, area: ctx.area,
    created_by: ctx.userId, name }));
}

export function updateSupplier(client, ctx, id, draft) {
  context(client, ctx);
  validateId(id);
  const { name } = fieldsOrReject(() => validateSupplier({ area: ctx.area, name: draft?.name }));
  return write(client, ctx, () => client.from('suppliers').update({ name }).eq('space_id', ctx.spaceId)
    .eq('area', ctx.area).eq('id', id), id);
}

export function deleteSupplier(client, ctx, id) {
  context(client, ctx);
  validateId(id);
  // Política de fornecedor sem propostas ainda aguarda decisão.
  throw failure('rejected');
}

export function createProposal(client, ctx, supplierId, draft) {
  context(client, ctx);
  validateId(supplierId);
  const fields = fieldsOrReject(() => validateProposal(draft || {}));
  return write(client, ctx, () => client.from('supplier_proposals').insert({ ...fields, space_id: ctx.spaceId,
    area: ctx.area, supplier_id: supplierId, created_by: ctx.userId }));
}

export function updateProposal(client, ctx, id, draft) {
  context(client, ctx);
  validateId(id);
  const fields = fieldsOrReject(() => validateProposal(draft || {}));
  return write(client, ctx, () => client.from('supplier_proposals').update(fields).eq('space_id', ctx.spaceId)
    .eq('area', ctx.area).eq('id', id), id);
}

export function deleteProposal(client, ctx, id) {
  context(client, ctx);
  validateId(id);
  return write(client, ctx, () => client.from('supplier_proposals').delete().eq('space_id', ctx.spaceId)
    .eq('area', ctx.area).eq('id', id), id);
}
