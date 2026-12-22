import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currency, parseMoney, publicKey, totals } from './domain.js';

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
