export const ACCOUNT_TYPES = {
  dinheiro: 'Dinheiro',
  conta_corrente: 'Conta corrente',
  poupanca: 'Poupança',
};

const length = (value) => Array.from(value).length;

export function validateAccount({ name, type, institution = '' }) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanInstitution = typeof institution === 'string' ? institution.trim() : '';
  if (!cleanName || length(cleanName) > 120) throw new Error('Informe um nome com até 120 caracteres.');
  if (!Object.hasOwn(ACCOUNT_TYPES, type)) throw new Error('Escolha um tipo de conta válido.');
  if (length(cleanInstitution) > 120) throw new Error('A instituição deve ter até 120 caracteres.');
  return { name: cleanName, type, institution: cleanInstitution };
}

function resultOrThrow(result) {
  if (result.error) throw result.error;
  return result.data;
}

// Uma lista parcial não deve ser apresentada como completa.
export async function loadFinanceAccounts(client, spaceId, userId) {
  if (!client || !spaceId || !userId) throw new Error('Contexto de acesso ausente.');
  const readMembership = async () => resultOrThrow(await client.from('space_members').select('role')
    .eq('space_id', spaceId).eq('user_id', userId).maybeSingle());
  const membership = await readMembership();
  if (!membership || !['owner', 'editor', 'viewer'].includes(membership.role)) {
    throw new Error('Acesso ao espaço não concedido.');
  }
  const accounts = [];
  let cursor = null;
  for (;;) {
    let query = client.from('finance_accounts')
      .select('id,space_id,name,type,institution,archived_at,created_by,created_at')
      .eq('space_id', spaceId).order('id', { ascending: true }).limit(500);
    if (cursor) query = query.gt('id', cursor);
    const page = resultOrThrow(await query);
    if (!Array.isArray(page)) throw new Error('Resposta de contas inválida.');
    if (!page.length) break;
    for (const account of page) {
      if (!account.id || account.space_id !== spaceId || (cursor && account.id <= cursor)) {
        throw new Error('Paginação de contas inválida.');
      }
      cursor = account.id;
      accounts.push(account);
    }
  }
  // Uma página vazia também pode resultar de revogação silenciosa pela RLS.
  const currentMembership = await readMembership();
  if (!currentMembership || currentMembership.role !== membership.role) {
    throw new Error('Acesso ao espaço mudou durante a leitura.');
  }
  return { role: membership.role, accounts };
}

export async function createFinanceAccount(client, spaceId, userId, draft) {
  const fields = validateAccount(draft);
  return resultOrThrow(await client.from('finance_accounts').insert({
    ...fields, space_id: spaceId, created_by: userId,
  }).select().single());
}

export async function renameFinanceAccount(client, spaceId, account, name) {
  const fields = validateAccount({ name, type: account.type, institution: account.institution });
  return resultOrThrow(await client.from('finance_accounts').update({ name: fields.name })
    .eq('space_id', spaceId).eq('id', account.id).is('archived_at', null).select().single());
}

export async function archiveFinanceAccount(client, spaceId, account) {
  return resultOrThrow(await client.from('finance_accounts').update({ archived_at: new Date().toISOString() })
    .eq('space_id', spaceId).eq('id', account.id).is('archived_at', null).select().single());
}
