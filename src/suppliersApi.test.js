import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';
import * as lockedApi from './suppliersApi.js';

// Exercita a lógica experimental apenas numa cópia em memória. A API real
// permanece bloqueada até haver persistência segura da trava entre reinícios.
const source = await readFile(new URL('./suppliersApi.js', import.meta.url), 'utf8');
assert.ok(source.includes('const SUPPLIERS_INTEGRATION_BLOCKED = true;'));
const experimental = source
  .replace('const SUPPLIERS_INTEGRATION_BLOCKED = true;', 'const SUPPLIERS_INTEGRATION_BLOCKED = false;')
  .replace("'./suppliers.js'", JSON.stringify(new URL('./suppliers.js', import.meta.url).href));
assert.notEqual(experimental, source);
const {
  loadSuppliers, normalizeProposalCents, createSupplier, updateSupplier, deleteSupplier,
  createProposal, updateProposal, deleteProposal,
} = await import(`data:text/javascript;base64,${Buffer.from(experimental).toString('base64')}`);

const ctx = { spaceId: 'espaco', userId: 'usuario', area: 'casamento' };
const supplier = (id) => ({ id, space_id: ctx.spaceId, area: ctx.area, name: 'Fornecedor' });
const proposal = (id, amount_cents, supplier_id = '001') => ({
  id, space_id: ctx.spaceId, area: ctx.area, supplier_id, description: 'Proposta',
  amount_cents, valid_until: null,
});
const ok = (data) => ({ data, error: null });
const member = () => ok({ role: 'owner' });
const sessionResult = (token = 'token', id = ctx.userId) => ok({ session: { access_token: token, user: { id } } });

function fakeClient(responses, sessions = [sessionResult(), sessionResult()]) {
  const calls = [];
  return {
    calls,
    auth: { getSession: async () => sessions.shift() ?? sessionResult() },
    from(table) {
      const call = { table, steps: [] };
      calls.push(call);
      const query = {};
      for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'order', 'limit', 'gt', 'setHeader']) {
        query[method] = (...args) => { call.steps.push([method, ...args]); return query; };
      }
      const run = () => {
        const next = responses.shift();
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
      };
      query.maybeSingle = run;
      query.then = (resolve, reject) => run().then(resolve, reject);
      return query;
    },
  };
}

async function boundClient(responses) {
  const client = fakeClient([member(), ok([]), ok([]), member(), ...responses]);
  const { sessionBinding } = await loadSuppliers(client, ctx);
  client.calls.length = 0;
  return { client, bound: { ...ctx, binding: sessionBinding } };
}

test('API real recusa escrita mesmo com vínculo e sessão válidos', async () => {
  const client = fakeClient([member(), ok([]), ok([]), member()]);
  const { sessionBinding } = await lockedApi.loadSuppliers(client, ctx);
  client.calls.length = 0;
  await assert.rejects(lockedApi.updateSupplier(client, { ...ctx, binding: sessionBinding },
    'id', { name: 'Novo' }), (error) => error.kind === 'rejected');
  assert.equal(client.calls.length, 0);
});

test('normaliza null e números PostgREST exatos, rejeitando entradas inseguras', async () => {
  for (const [value, expected] of [[null, null], [0, '0'], [9000000000000, '9000000000000'],
    ['0', '0'], ['9000000000000', '9000000000000']]) {
    assert.equal(normalizeProposalCents(value), expected);
  }
  for (const value of [undefined, -0, -1, 0.1, 9000000000001, Number.MAX_SAFE_INTEGER + 1,
    NaN, Infinity, '00', '1.0', '-1', '', 1n, true, {}, []]) {
    assert.throws(() => normalizeProposalCents(value), /Centavos/);
  }
  const client = fakeClient([member(), ok([supplier('001')]), ok([]),
    ok([proposal('001', null), proposal('002', 0), proposal('003', 9000000000000)]), ok([]), member()]);
  const result = await loadSuppliers(client, ctx);
  assert.deepEqual(result.proposals.map((p) => p.amount_cents), [null, '0', '9000000000000']);
});

test('pagina até vazio mesmo com páginas curtas, sem truncar e com filtros explícitos', async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => supplier(String(i).padStart(4, '0')));
  const client = fakeClient([member(), ok(rows.slice(0, 500)), ok(rows.slice(500, 501)),
    ok(rows.slice(501)), ok([]), ok([]), member()]);
  const result = await loadSuppliers(client, ctx);
  assert.equal(result.suppliers.length, 1001);
  const queries = client.calls.filter((call) => call.table === 'suppliers');
  assert.equal(queries.length, 4);
  for (const call of queries) {
    assert.ok(call.steps.some((step) => step[0] === 'eq' && step[1] === 'space_id' && step[2] === ctx.spaceId));
    assert.ok(call.steps.some((step) => step[0] === 'eq' && step[1] === 'area' && step[2] === ctx.area));
    assert.ok(call.steps.some((step) => step[0] === 'order' && step[1] === 'id'));
  }
  assert.ok(queries[1].steps.some((step) => step[0] === 'gt' && step[2] === '0499'));
});

test('falhas, acesso incerto, órfãos, moeda inválida e paginação sem avanço bloqueiam a leitura', async () => {
  const datasets = [
    [member(), ok([supplier('001')]), ok([supplier('001')])],
    [member(), ok([{ ...supplier('001'), space_id: 'outro' }])],
    [member(), ok([supplier('001')]), ok([]), ok([proposal('001', 0, 'outra')]), ok([])],
    [member(), ok([supplier('001')]), ok([]), ok([proposal('001', 1.5)]), ok([])],
    [member(), ok([supplier('001')]), { error: { code: '42501' } }],
    [member(), ok([]), ok([]), ok({ role: 'viewer' })],
    [ok(null)],
  ];
  for (const responses of datasets) await assert.rejects(loadSuppliers(fakeClient(responses), ctx));
  await assert.rejects(loadSuppliers(fakeClient([member(), ok([]), ok([]), member()],
    [sessionResult(), sessionResult('outro')]), ctx), /Acesso mudou/);
  await assert.rejects(loadSuppliers(fakeClient([], [sessionResult('token', 'outro')]), ctx), /Sessão/);
  await assert.rejects(loadSuppliers(fakeClient([member(), { error: { code: '42501' } }]), ctx));
});

test('escritas enviam apenas campos válidos, autoria e filtros, sem novas tentativas', async () => {
  const record = { id: 'id', space_id: ctx.spaceId, area: ctx.area };
  const operations = [
    ['suppliers', (c, bound) => createSupplier(c, bound, { name: '  Nome  ' }), ['insert', {
      space_id: ctx.spaceId, area: ctx.area, created_by: ctx.userId, name: 'Nome' }]],
    ['suppliers', (c, bound) => updateSupplier(c, bound, 'id', { name: ' Outro ' }), ['update', { name: 'Outro' }]],
    ['supplier_proposals', (c, bound) => createProposal(c, bound, 'fornecedor', { description: ' Texto ', amount: '0,00', validUntil: '' }),
      ['insert', { description: 'Texto', amount_cents: '0', valid_until: null, space_id: ctx.spaceId,
        area: ctx.area, supplier_id: 'fornecedor', created_by: ctx.userId }]],
    ['supplier_proposals', (c, bound) => updateProposal(c, bound, 'id', { description: 'Texto', amount: '', validUntil: null }),
      ['update', { description: 'Texto', amount_cents: null, valid_until: null }]],
    ['supplier_proposals', (c, bound) => deleteProposal(c, bound, 'id'), ['delete']],
  ];
  for (const [table, operation, first] of operations) {
    const { client, bound } = await boundClient([ok([record])]);
    assert.deepEqual(await operation(client, bound), record);
    assert.equal(client.calls.length, 1);
    assert.equal(client.calls[0].table, table);
    assert.deepEqual(client.calls[0].steps[0], first);
    if (first[0] !== 'insert') {
      for (const [key, value] of [['id', 'id'], ['space_id', ctx.spaceId], ['area', ctx.area]]) {
        assert.ok(client.calls[0].steps.some((step) => step[0] === 'eq' && step[1] === key && step[2] === value));
      }
    }
    assert.ok(client.calls[0].steps.some((step) => step[0] === 'setHeader'
      && step[1] === 'Authorization' && step[2] === 'Bearer token'));
  }
  assert.throws(() => createProposal(fakeClient([]), ctx, 'id',
    { description: 'A', amount: '1,001', validUntil: '' }), (e) => e.kind === 'rejected');
});

test('rejeição confirmada é distinta de timeout, zero linhas, 5xx e retorno ambíguo', async () => {
  for (const [response, kind] of [
    [{ error: { code: '23503' }, status: 409 }, 'rejected'],
    [{ error: { code: '42501' }, status: 403 }, 'rejected'],
    [new Error('timeout'), 'uncertain'],
    [{ error: { code: '23503' }, status: 500 }, 'uncertain'],
    [ok([]), 'uncertain'],
    [ok([{ id: 'outro', space_id: ctx.spaceId, area: ctx.area }]), 'uncertain'],
  ]) {
    const { client, bound } = await boundClient([response]);
    await assert.rejects(deleteProposal(client, bound, 'id'), (e) => e.kind === kind);
    assert.equal(client.calls.length, 1);
  }
});

test('exclusão de fornecedor não é enviada enquanto decisão estiver pendente', async () => {
  const { client, bound } = await boundClient([]);
  assert.throws(() => deleteSupplier(client, bound, 'id'), (error) => error.kind === 'rejected');
  assert.equal(client.calls.length, 0);
});

test('escrita exige identidade e sessão da leitura sem construir pedido com outro usuário', async () => {
  const { client, bound } = await boundClient([]);
  client.auth.getSession = async () => sessionResult('token-b', 'outro');
  await assert.rejects(updateSupplier(client, bound, 'id', { name: 'Novo' }), (e) => e.kind === 'rejected');
  assert.equal(client.calls.length, 0);
  client.auth.getSession = async () => sessionResult('token-novo');
  await assert.rejects(updateSupplier(client, bound, 'id', { name: 'Novo' }), (e) => e.kind === 'rejected');
  assert.equal(client.calls.length, 0);
  await assert.rejects(updateSupplier(client, { ...bound, binding: {} }, 'id', { name: 'Novo' }), (e) => e.kind === 'rejected');
  assert.equal(client.calls.length, 0);
});

test('SDK fixa bearer capturado mesmo se sessão mudar entre conferência e envio', async () => {
  let activeUser = ctx.userId;
  let activeToken = 'token-a-ficticio';
  let switchAfterChecks = 0;
  const writes = [];
  const client = createClient('https://example.invalid', 'chave-publica-ficticia', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (init.method === 'PATCH') {
        writes.push(new Headers(init.headers).get('authorization'));
        return new Response(JSON.stringify([{ id: 'id', space_id: ctx.spaceId, area: ctx.area }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      const rows = path.endsWith('/space_members') ? [{ role: 'owner' }] : [];
      return new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } },
  });
  client.auth.getSession = async () => {
    const result = sessionResult(activeToken, activeUser);
    if (switchAfterChecks > 0 && --switchAfterChecks === 0) {
      activeUser = 'outro';
      activeToken = 'token-b-ficticio';
    }
    return result;
  };
  const { sessionBinding } = await loadSuppliers(client, ctx);
  const bound = { ...ctx, binding: sessionBinding };
  activeUser = 'outro';
  activeToken = 'token-b-ficticio';
  await assert.rejects(updateSupplier(client, bound, 'id', { name: 'Novo' }), (e) => e.kind === 'rejected');
  assert.deepEqual(writes, []);
  activeUser = ctx.userId;
  activeToken = 'token-a-ficticio';
  switchAfterChecks = 1;
  await assert.rejects(updateSupplier(client, bound, 'id', { name: 'Novo' }), (e) => e.kind === 'rejected');
  assert.deepEqual(writes, []);
  activeUser = ctx.userId;
  activeToken = 'token-a-ficticio';
  // Troca após a última verificação: nunca substitui o bearer fixado por B.
  switchAfterChecks = 2;
  await updateSupplier(client, bound, 'id', { name: 'Novo' });
  assert.deepEqual(writes, ['Bearer token-a-ficticio']);
});
