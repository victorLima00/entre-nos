import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareProposals, parseProposalAmount, proposalValidity, validateCivilDate, validateProposal, validateSupplier } from './suppliers.js';

test('campos preservam texto interno e contam pontos Unicode', () => {
  assert.deepEqual(validateSupplier({ area: 'casamento', name: '\u00a0 Flores  azuis \ufeff' }),
    { area: 'casamento', name: 'Flores  azuis' });
  assert.equal(validateSupplier({ area: 'apartamento', name: '😀'.repeat(120) }).name, '😀'.repeat(120));
  for (const name of ['', '\u00a0 \ufeff', 'x'.repeat(121), '\u0000', '\ud800']) {
    assert.throws(() => validateSupplier({ area: 'casamento', name }), /Nome/);
  }
  assert.throws(() => validateSupplier({ area: 'financas', name: 'X' }), /Área/);
  assert.equal(validateProposal({ description: ` ${'😀'.repeat(4000)} ` }).description, '😀'.repeat(4000));
  assert.throws(() => validateProposal({ description: 'x'.repeat(4001) }), /Descrição/);
});

test('valor opcional pt-BR usa centavos exatos, sem arredondar', () => {
  for (const [input, expected] of [[null, null], ['', null], ['  ', null], ['0', '0'],
    ['0,01', '1'], ['1.234,5', '123450'], ['90.000.000.000,00', '9000000000000']]) {
    assert.equal(parseProposalAmount(input), expected);
  }
  for (const invalid of ['-1', '1,001', '90.000.000.000,01', '1.23', '1,', 'R$ 1', '1e3', 0]) {
    assert.throws(() => parseProposalAmount(invalid), /Valor/);
  }
  assert.deepEqual(validateProposal({ description: ' Olá ', amount: '0,00', validUntil: '' }),
    { description: 'Olá', amount_cents: '0', valid_until: null });
});

test('datas civis reais não dependem de fuso ou relógio do processo', () => {
  for (const invalid of ['2026-02-29', '1900-02-29', '2026-04-31', '0000-01-01', '22/12/2026', '2026-1-01']) {
    assert.throws(() => validateCivilDate(invalid), /Data/);
  }
  assert.equal(validateCivilDate('2000-02-29'), '2000-02-29');
  for (const [date, label] of [[null, 'Sem validade informada'], ['2026-12-21', 'Vencida'],
    ['2026-12-22', 'Dentro da validade'], ['2026-12-23', 'Dentro da validade']]) {
    assert.equal(proposalValidity(date, '2026-12-22'), label);
  }
  assert.throws(() => proposalValidity(null, null), /hoje/);
});

test('comparação preserva ordem e null versus zero e rejeita contextos mistos', () => {
  const a = { id: 'a', space_id: 's', area: 'casamento', supplier_id: 'f', supplier_name: 'Fornecedor',
    description: 'A', amount_cents: null, valid_until: null };
  const b = { ...a, id: 'b', description: 'B', amount_cents: '0', valid_until: '2026-12-22' };
  const copy = structuredClone([a, b]);
  const compared = compareProposals([a, b], 's', 'casamento', '2026-12-22');
  assert.deepEqual(compared.map((p) => [p.id, p.amount_cents, p.validity]),
    [['a', null, 'Sem validade informada'], ['b', '0', 'Dentro da validade']]);
  assert.deepEqual([a, b], copy);
  for (const invalid of [{ ...b, space_id: 'outro' }, { ...b, area: 'apartamento' },
    { ...b, amount_cents: '00' }, { ...b, amount_cents: '9000000000001' }, a]) {
    assert.throws(() => compareProposals([a, invalid], 's', 'casamento', '2026-12-22'));
  }
  const many = Array.from({ length: 11 }, (_, i) => ({ ...a, id: String(i) }));
  assert.equal(compareProposals(many.slice(0, 10), 's', 'casamento', '2026-12-22').length, 10);
  assert.throws(() => compareProposals(many, 's', 'casamento', '2026-12-22'), /Comparação inválida/);
});
