import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryProgress, entriesCsv, expensesBy, filterEntries, percentage, previousMonth, taskSummary, upcomingTasks } from './insights.js';

const entries = [
  { area: 'financas', kind: 'despesa', title: 'Mercado', category: 'Alimentação', entry_date: '2026-02-01', amount_cents: 5000 },
  { area: 'financas', kind: 'despesa', title: 'Feira', category: 'Alimentação', entry_date: '2026-02-02', amount_cents: 3000 },
  { area: 'financas', kind: 'despesa', title: 'Conta', category: '', entry_date: '2026-01-30', amount_cents: 2000 },
  { area: 'trabalho', kind: 'tarefa', title: 'Entregar', category: 'Projeto', entry_date: '2026-02-01', done: false },
  { area: 'trabalho', kind: 'tarefa', title: 'Concluída', category: 'Projeto', entry_date: '2026-02-02', done: true },
  { area: 'trabalho', kind: 'tarefa', title: 'Sem prazo', category: '', entry_date: null, done: false },
];

test('despesas por categoria e dia não incluem outro mês nem tarefas', () => {
  assert.deepEqual(expensesBy(entries, '2026-02', 'category'), [{ label: 'Alimentação', amount: 8000n }]);
  assert.deepEqual(expensesBy(entries, '2026-02', 'entry_date'), [{ label: '2026-02-01', amount: 5000n }, { label: '2026-02-02', amount: 3000n }]);
  assert.deepEqual(expensesBy(entries, '2026-01', 'category'), [{ label: 'Sem categoria', amount: 2000n }]);
});

test('agrupamento e percentual mantêm precisão com somas grandes', () => {
  const large = Array.from({ length: 1001 }, () => ({ kind: 'despesa', entry_date: '2026-02-01', category: 'A', amount_cents: 9000000000000 }));
  large.push({ kind: 'despesa', entry_date: '2026-02-01', category: 'A', amount_cents: 1 });
  assert.equal(expensesBy(large, '2026-02', 'category')[0].amount, 9009000000000001n);
  assert.equal(percentage(1n, 8n), 13n);
});
test('mês anterior trata virada de ano e rejeita mês inválido', () => {
  assert.equal(previousMonth('2026-01'), '2025-12');
  assert.equal(previousMonth('2026-02'), '2026-01');
  assert.equal(previousMonth('2026-00'), null);
  assert.equal(previousMonth('0001-01'), null);
  assert.equal(previousMonth('0001-02'), '0001-01');
});

test('resumo e agenda não contam tarefa concluída, sem data ou além da janela', () => {
  assert.deepEqual(taskSummary(entries, '2026-02-02'), { total: 3, completed: 1, pending: 2, overdue: 1 });
  assert.deepEqual(upcomingTasks(entries, '2026-02-02').map((entry) => entry.title), ['Entregar']);
  assert.deepEqual(categoryProgress(entries), [
    { label: 'Projeto', total: 2, completed: 1 }, { label: 'Sem categoria', total: 1, completed: 0 },
  ]);
});

test('agenda inclui atrasadas e os sete dias incluindo hoje, em ordem', () => {
  const task = (title, date, done = false) => ({ kind: 'tarefa', title, entry_date: date, done });
  const dates = [task('fora', '2026-03-08'), task('último dia', '2026-03-07'), task('hoje', '2026-03-01'), task('atrasada', '2026-02-28'), task('concluída', '2026-03-01', true), task('sem data', null)];
  assert.deepEqual(upcomingTasks(dates, '2026-03-01').map((item) => item.title), ['atrasada', 'hoje', 'último dia']);
});

test('filtro procura sem acentos e filtra estado apenas de tarefas', () => {
  assert.deepEqual(filterEntries(entries, { query: 'alimentacao' }).map((entry) => entry.title), ['Mercado', 'Feira']);
  assert.deepEqual(filterEntries(entries, { status: 'concluida' }).map((entry) => entry.title), ['Concluída']);
  assert.deepEqual(filterEntries(entries, { kind: 'despesa', status: 'pendente' }), []);
});

test('CSV escapa aspas e fórmulas e preserva centavos', () => {
  const csv = entriesCsv([{ area: 'financas', kind: 'despesa', title: '=1+1', category: 'a;"b"', entry_date: '2026-02-01', amount_cents: 1234, details: '  @teste' }]);
  assert.match(csv, /"'=1\+1"/);
  assert.match(csv, /"a;""b"""/);
  assert.match(csv, /"12,34"/);
  assert.match(csv, /"'  @teste"/);
  assert.match(entriesCsv([{ title: '\ttexto' }]), /"'\ttexto"/);
});
