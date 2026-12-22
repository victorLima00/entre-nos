import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNT_TYPES, archiveFinanceAccount, createFinanceAccount, loadFinanceAccounts,
  renameFinanceAccount, validateAccount,
} from './financeAccounts.js';

function fakeClient(responses) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, steps: [] };
      calls.push(call);
      const query = {};
      for (const method of ['select', 'eq', 'order', 'limit', 'gt', 'insert', 'update', 'is']) {
        query[method] = (...args) => { call.steps.push([method, ...args]); return query; };
      }
      const resolve = () => Promise.resolve(responses.shift() ?? { data: [], error: null });
      query.maybeSingle = resolve;
      query.single = resolve;
      query.then = (ok, fail) => resolve().then(ok, fail);
      return query;
    },
  };
}
const ok = (data) => ({ data, error: null });
const failed = { data: null, error: new Error('fictício') };
const account = (id, space = 'space-a') => ({
  id, space_id: space, name: 'Conta', type: 'dinheiro', institution: '', archived_at: null,
});

test('validação normaliza campos, aceita duplicados e rejeita dados inválidos', () => {
  const draft = { name: '  Conta  ', type: 'poupanca', institution: '  Banco  ' };
  assert.deepEqual(validateAccount(draft), { name: 'Conta', type: 'poupanca', institution: 'Banco' });
  assert.deepEqual(validateAccount(draft), validateAccount(draft));
  assert.deepEqual(Object.keys(ACCOUNT_TYPES), ['dinheiro', 'conta_corrente', 'poupanca']);
  assert.throws(() => validateAccount({ ...draft, name: ' \t ' }), /nome/);
  assert.throws(() => validateAccount({ ...draft, name: 'x'.repeat(121) }), /nome/);
  assert.equal(validateAccount({ ...draft, name: '😀'.repeat(120) }).name.length, 240);
  assert.throws(() => validateAccount({ ...draft, type: 'cartao' }), /tipo/);
  assert.throws(() => validateAccount({ ...draft, institution: 'i'.repeat(121) }), /instituição/);
  assert.equal(validateAccount({ ...draft, institution: '' }).institution, '');
});

test('leitura exige vínculo e percorre páginas pequenas até a página vazia', async () => {
  const client = fakeClient([ok({ role: 'viewer' }), ok([account('01')]), ok([account('02')]), ok([]), ok({ role: 'viewer' })]);
  assert.deepEqual(await loadFinanceAccounts(client, 'space-a', 'user-a'),
    { role: 'viewer', accounts: [account('01'), account('02')] });
  assert.deepEqual(client.calls[0].steps, [
    ['select', 'role'], ['eq', 'space_id', 'space-a'], ['eq', 'user_id', 'user-a'],
  ]);
  assert.ok(client.calls[2].steps.some((step) => step[0] === 'gt' && step[2] === '01'));
  assert.equal(client.calls.length, 5);
});

test('revogação ou mudança de papel durante paginação invalida a lista', async () => {
  for (const finalMembership of [null, { role: 'viewer' }]) {
    const client = fakeClient([ok({ role: 'owner' }), ok([account('01')]), ok([]), ok(finalMembership)]);
    await assert.rejects(loadFinanceAccounts(client, 'space-a', 'user-a'), /acesso.*mudou/i);
  }
});

test('nega ausência de acesso e não retorna lista parcial ou paginação inválida', async () => {
  const noAccess = fakeClient([ok(null)]);
  await assert.rejects(loadFinanceAccounts(noAccess, 'space-a', 'user-a'), /Acesso/);
  assert.equal(noAccess.calls.length, 1);
  await assert.rejects(loadFinanceAccounts(fakeClient([ok({ role: 'owner' }), ok([account('01')]), failed]),
    'space-a', 'user-a'), /fictício/);
  await assert.rejects(loadFinanceAccounts(fakeClient([ok({ role: 'editor' }), ok([account('01')]), ok([account('01')])]),
    'space-a', 'user-a'), /Paginação/);
  await assert.rejects(loadFinanceAccounts(fakeClient([ok({ role: 'owner' }), ok([account('01', 'space-b')])]),
    'space-a', 'user-a'), /Paginação/);
});

test('cadastro envia identidade e campos normalizados sem retry', async () => {
  const saved = account('01');
  const client = fakeClient([ok(saved)]);
  assert.equal(await createFinanceAccount(client, 'space-a', 'user-a',
    { name: ' Conta ', type: 'dinheiro' }), saved);
  assert.deepEqual(client.calls[0].steps[0], ['insert', {
    name: 'Conta', type: 'dinheiro', institution: '', space_id: 'space-a', created_by: 'user-a',
  }]);
  const denied = fakeClient([failed]);
  await assert.rejects(createFinanceAccount(denied, 'space-a', 'user-a',
    { name: 'Conta', type: 'dinheiro' }), /fictício/);
  assert.equal(denied.calls.length, 1);
});

test('renomeação e arquivamento restringem espaço, id e conta ativa', async () => {
  for (const action of ['rename', 'archive']) {
    const client = fakeClient([ok(account('01'))]);
    if (action === 'rename') await renameFinanceAccount(client, 'space-a', account('01'), ' Novo ');
    else await archiveFinanceAccount(client, 'space-a', account('01'));
    const steps = client.calls[0].steps;
    assert.ok(steps.some((step) => step[0] === 'eq' && step[1] === 'space_id' && step[2] === 'space-a'));
    assert.ok(steps.some((step) => step[0] === 'eq' && step[1] === 'id' && step[2] === '01'));
    assert.ok(steps.some((step) => step[0] === 'is' && step[1] === 'archived_at' && step[2] === null));
    if (action === 'rename') assert.deepEqual(steps[0], ['update', { name: 'Novo' }]);
    else assert.ok(!Number.isNaN(Date.parse(steps[0][1].archived_at)));
  }
  await assert.rejects(renameFinanceAccount(fakeClient([failed]), 'space-a', account('01'), 'Novo'), /fictício/);
  await assert.rejects(archiveFinanceAccount(fakeClient([failed]), 'space-a', account('01')), /fictício/);
});
