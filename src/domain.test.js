import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currency, entryAmountLabel, financialCents, financialEntriesWithoutValidDate, parseMoney, publicKey, totals } from './domain.js';

test('aceita chave pública atual e mantém compatibilidade com nome antigo', () => {
  assert.equal(publicKey({ VITE_SUPABASE_PUBLISHABLE_KEY: 'publica', VITE_SUPABASE_ANON_KEY: 'anterior' }), 'publica');
  assert.equal(publicKey({ VITE_SUPABASE_ANON_KEY: 'anterior' }), 'anterior');
  assert.equal(publicKey({ SUPABASE_SECRET_KEY: 'segredo' }), undefined);
});

test('interpreta reais em formato brasileiro sem arredondamento implícito', () => {
  assert.equal(parseMoney('1.234,56'), 123456);
  assert.equal(parseMoney('10,5'), 1050);
  assert.equal(parseMoney('0,01'), 1);
  for (const value of ['', '0', '-1', '1,234', '1.50', 'abc', '90000000000,01']) {
    assert.equal(parseMoney(value), null);
  }
});

test('resumo inclui apenas receitas e despesas do mês escolhido', () => {
  const entries = [
    { entry_date: '2026-03-01', kind: 'receita', amount_cents: 50000 },
    { entry_date: '2026-03-10', kind: 'despesa', amount_cents: 1234 },
    { entry_date: '2026-04-10', kind: 'despesa', amount_cents: 9999 },
    { entry_date: null, kind: 'tarefa', amount_cents: null },
  ];
  assert.deepEqual(totals(entries, '2026-03'), { income: 50000n, expense: 1234n });
});

test('preserva centavos em somas acima do limite seguro do JavaScript', () => {
  const entries = Array.from({ length: 1001 }, () => ({ entry_date: '2026-03-01', kind: 'despesa', amount_cents: 9000000000000 }));
  entries.push({ entry_date: '2026-03-01', kind: 'despesa', amount_cents: 1 });
  assert.equal(totals(entries, '2026-03').expense, 9009000000000001n);
  assert.equal(currency(9009000000000001n), 'R$\u00a090.090.000.000.000,01');
  assert.equal(currency(-1n), '-R$\u00a00,01');
});

test('totais mensais excluem datas impossíveis, malformadas, não textuais e mês vazio', () => {
  const entries = [
    { entry_date: '2024-02-29', kind: 'receita', amount_cents: 1000 },
    { entry_date: '2024-02-30', kind: 'receita', amount_cents: 9999 },
    { entry_date: '2024-02-29T00:00:00', kind: 'despesa', amount_cents: 9999 },
    { entry_date: 42, kind: 'despesa', amount_cents: 9999 },
  ];
  assert.deepEqual(totals(entries, '2024-02'), { income: 1000n, expense: 0n });
  assert.deepEqual(totals(entries, ''), { income: 0n, expense: 0n });
});

test('conta receitas e despesas sem data válida sem atribuir mês ou arredondar valores', () => {
  const entries = [
    { kind: 'receita', entry_date: '2026-02-30', amount_cents: '9000000000000' },
    { kind: 'receita', entry_date: null, amount_cents: 2 },
    { kind: 'despesa', entry_date: '', amount_cents: 300 },
    { kind: 'despesa', entry_date: 42, amount_cents: 400n },
    { kind: 'despesa', entry_date: '2026-02-28', amount_cents: 999 },
    { kind: 'tarefa', entry_date: '2026-02-30', amount_cents: 999 },
  ];
  assert.deepEqual(financialEntriesWithoutValidDate(entries), {
    receita: { count: 2, amount: 9000000000002n }, despesa: { count: 2, amount: 700n },
  });
  assert.deepEqual(totals(entries, '2026-02'), { income: 0n, expense: 999n });
});

test('valor excluído fica indisponível quando algum centavo é inválido ou impreciso', () => {
  for (const bad of [null, '', true, -1, 0, 0.1, Number.MAX_SAFE_INTEGER + 1, '1.2', '9000000000001', {}]) {
    const groups = financialEntriesWithoutValidDate([
      { kind: 'receita', entry_date: null, amount_cents: bad },
      { kind: 'receita', entry_date: ' ', amount_cents: 100 },
    ]);
    assert.deepEqual(groups.receita, { count: 2, amount: null });
  }
});

test('formatação da lista só aceita centavos inteiros e positivos dentro do contrato', () => {
  for (const bad of [1.1, null, '', true, -1, 0, Number.MAX_SAFE_INTEGER + 1, '1.2', '9000000000001', {}, NaN, Infinity]) {
    assert.equal(financialCents(bad), null);
    assert.equal(entryAmountLabel({ kind: 'despesa', amount_cents: bad }), 'Valor indisponível');
  }
  assert.equal(entryAmountLabel({ kind: 'nota', amount_cents: null }), null);
  assert.equal(entryAmountLabel({ kind: 'receita', amount_cents: '9000000000000' }), '+R$\u00a090.000.000.000,00');
  assert.equal(entryAmountLabel({ kind: 'despesa', amount_cents: 1234 }), '−R$\u00a012,34');
  assert.equal(financialCents(1n), 1n);
});

test('totais com valor inconsistente não arredondam nem ocultam a indisponibilidade', () => {
  const items = [
    { kind: 'receita', entry_date: '2026-02-01', amount_cents: 100 },
    { kind: 'despesa', entry_date: '2026-02-01', amount_cents: 1.1 },
    { kind: 'despesa', entry_date: '2026-02-02', amount_cents: 200 },
  ];
  assert.deepEqual(totals(items, '2026-02'), { income: 100n, expense: null });
});
