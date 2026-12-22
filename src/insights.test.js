import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryProgress, entriesCsv, expensesBy, filterEntries, InvalidCsvFinancialValue, percentage, previousMonth, taskSummary, upcomingTasks } from './insights.js';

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

test('datas inválidas e ausência de relógio não se tornam atrasos nem prazos confiáveis', () => {
  const task = (title, entry_date, done = false) => ({ kind: 'tarefa', title, entry_date, done });
  const tasks = [
    task('inválida', '2026-02-30'), task('malformada', '2026-02-01T00:00:00'),
    task('número', 42), task('sem data', null), task('atrasada', '2026-02-28'),
    task('hoje', '2026-03-01'), task('feita', '2026-02-28', true),
  ];
  assert.deepEqual(taskSummary(tasks, '2026-03-01'), { total: 7, completed: 1, pending: 6, overdue: 1 });
  assert.deepEqual(upcomingTasks(tasks, '2026-03-01').map((item) => item.title), ['atrasada', 'hoje']);
  assert.deepEqual(taskSummary(tasks, ''), { total: 7, completed: 1, pending: 6, overdue: null });
  assert.equal(upcomingTasks(tasks, ''), null);
});

test('agenda respeita extremos civis, viradas e anos bissextos sem extrapolar calendário', () => {
  const task = (entry_date) => ({ kind: 'tarefa', title: entry_date, entry_date, done: false });
  const names = (dates, today) => upcomingTasks(dates.map(task), today).map((item) => item.title);
  assert.deepEqual(names(['9999-12-30', '9999-12-31'], '9999-12-31'), ['9999-12-30', '9999-12-31']);
  assert.deepEqual(names(['0001-01-01', '0001-01-07', '0001-01-08'], '0001-01-01'), ['0001-01-01', '0001-01-07']);
  assert.deepEqual(names(['2024-02-29', '2024-03-04', '2024-03-05', '2023-02-29'], '2024-02-27'), ['2024-02-29', '2024-03-04']);
  assert.deepEqual(names(['2026-12-31', '2027-01-06', '2027-01-07'], '2026-12-31'), ['2026-12-31', '2027-01-06']);
});

test('despesas inválidas são excluídas de todos os agrupamentos mensais', () => {
  const items = [
    { kind: 'despesa', title: 'Válida', category: 'A', entry_date: '2024-02-29', amount_cents: 500 },
    { kind: 'despesa', title: 'Inválida', category: 'A', entry_date: '2024-02-30', amount_cents: 100 },
    { kind: 'despesa', title: 'Formato', category: 'B', entry_date: '2024-02-29T00:00:00', amount_cents: 300 },
    { kind: 'despesa', title: 'Outro tipo', category: 'C', entry_date: 42, amount_cents: 200 },
  ];
  assert.deepEqual(expensesBy(items, '2024-02', 'category'), [{ label: 'A', amount: 500n }]);
  assert.deepEqual(expensesBy(items, '2024-02', 'entry_date'), [{ label: '2024-02-29', amount: 500n }]);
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

test('CSV representa exatamente os limites válidos e deixa tipos não financeiros sem valor', () => {
  const csv = entriesCsv([
    { area: 'financas', kind: 'receita', title: 'mínimo', amount_cents: 1 },
    { area: 'financas', kind: 'despesa', title: 'máximo', amount_cents: '9000000000000' },
    { area: 'trabalho', kind: 'tarefa', title: 'tarefa', amount_cents: null, done: false },
    { area: 'trabalho', kind: 'nota', title: 'nota', amount_cents: 1.1 },
  ]);
  const lines = csv.split('\r\n');
  assert.ok(lines[0].startsWith('\uFEFF'));
  assert.match(lines[1], /"0,01"/);
  assert.match(lines[2], /"90000000000,00"/);
  assert.match(lines[3], /"tarefa";"";"";"";"Não"/);
  assert.match(lines[4], /"nota";"";"";"";""/);
});

test('CSV rejeita integralmente valores financeiros inválidos em qualquer posição', () => {
  for (const bad of [1.1, 0, -1, null, undefined, true, '', '1.1', '9000000000001',
    Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, {}]) {
    const invalid = { kind: 'despesa', amount_cents: bad };
    const valid = { kind: 'receita', amount_cents: 1234 };
    for (const rows of [[invalid, valid], [valid, invalid]]) {
      assert.throws(() => entriesCsv(rows), InvalidCsvFinancialValue, String(bad));
    }
  }
});
