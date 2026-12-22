import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';
import { currency } from './domain.js';
import {
  buildExpenseTrend, expenseTrendMonths, formatPercentHundredths,
} from './expenseTrend.js';

const expense = (month, cents, extra = {}) => ({
  space_id: 's', area: 'financas', kind: 'despesa', entry_date: `${month}-01`, amount_cents: cents, ...extra,
});
const trend = (entries, month = '2026-03', today = '2026-04-15', spaceId = 's') =>
  buildExpenseTrend(entries, { spaceId, month, today });

test('janela gera seis meses cronológicos e respeita os limites 0001 e 9999', () => {
  assert.deepEqual(expenseTrendMonths('2026-03'), {
    status: 'ready', months: ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03'],
  });
  assert.deepEqual(expenseTrendMonths('0001-06'), {
    status: 'ready', months: ['0001-01', '0001-02', '0001-03', '0001-04', '0001-05', '0001-06'],
  });
  for (const month of ['0001-01', '0001-02', '0001-03', '0001-04', '0001-05']) {
    assert.deepEqual(expenseTrendMonths(month), { status: 'unavailable', months: [] });
  }
  assert.deepEqual(expenseTrendMonths('9999-12').months,
    ['9999-07', '9999-08', '9999-09', '9999-10', '9999-11', '9999-12']);
  assert.deepEqual(expenseTrendMonths('2026-13'), { status: 'invalid', months: [] });
});

test('contagem e soma consideram somente despesas financeiras datadas do espaço atual', () => {
  const result = trend([
    expense('2026-03', 100),
    expense('2026-03', 200, { amount_cents: null }),
    expense('2026-03', 500, { space_id: 'outro' }),
    expense('2026-03', 500, { area: 'trabalho' }),
    expense('2026-03', 500, { kind: 'receita' }),
    expense('2026-02', 900),
  ]);
  assert.equal(result.months.at(-1).count, 2);
  assert.equal(result.months.at(-1).total, null);
  assert.equal(result.months.at(-2).count, 1);
  assert.equal(result.months.at(-2).total, 900n);
  assert.equal(result.months[0].count, 0);
  assert.equal(result.months[0].total, null);
  assert.equal(result.months[0].hasInvalidAmount, false);
  assert.equal(trend([expense('2026-03', 1)], '2026-03', '2026-03', '').status, 'context-unavailable');
});

test('datas extremas válidas são aceitas; inválidas e com horário não são atribuídas', () => {
  const january = buildExpenseTrend([
    { ...expense('0001-01', 1), entry_date: '0001-01-01' },
    { ...expense('0001-01', 2), entry_date: '0000-12-31' },
    { ...expense('0001-01', 3), entry_date: '0001-02-30' },
    { ...expense('0001-01', 4), entry_date: '0001-01-01T00:00:00Z' },
    { ...expense('0001-01', 5), entry_date: null },
    { ...expense('0001-01', 6), entry_date: 42 },
  ], { spaceId: 's', month: '0001-06', today: '0001-06-01' });
  assert.equal(january.months[0].count, 1);
  assert.equal(january.months[0].total, 1n);

  const december = buildExpenseTrend([
    { ...expense('9999-12', 7), entry_date: '9999-12-31' },
    { ...expense('9999-12', 8), entry_date: '10000-01-01' },
  ], { spaceId: 's', month: '9999-12', today: '9999-12-31' });
  assert.equal(december.months.at(-1).count, 1);
  assert.equal(december.months.at(-1).total, 7n);
});

test('conta lançamentos com valor inválido e invalida o total mensal inteiro', () => {
  const invalid = [null, undefined, 0, -1, 1.5, '1.2', '9000000000001', {}, true];
  for (const amount_cents of invalid) {
    const result = trend([expense('2026-03', 100), expense('2026-03', amount_cents)]);
    assert.equal(result.months.at(-1).count, 2);
    assert.equal(result.months.at(-1).total, null);
    assert.equal(result.months.at(-1).hasInvalidAmount, true);
  }
  const unaffected = trend([expense('2026-03', null), expense('2026-02', 250)]);
  assert.equal(unaffected.months.at(-2).total, 250n);
  assert.equal(unaffected.months.at(-1).total, null);
});

test('soma e moeda permanecem exatas acima de Number.MAX_SAFE_INTEGER', () => {
  const entries = Array.from({ length: 1001 }, () => expense('2026-03', 9000000000000));
  entries.push(expense('2026-03', 1));
  const result = trend(entries);
  assert.equal(result.months.at(-1).count, 1002);
  assert.equal(result.months.at(-1).total, 9009000000000001n);
  assert.equal(currency(result.months.at(-1).total), 'R$\u00a090.090.000.000.000,01');
});

test('comparações usam apenas pares adjacentes confiáveis e não atravessam lacunas', () => {
  const result = trend([
    expense('2025-10', 100), expense('2025-11', 200),
    expense('2025-12', 300, { amount_cents: 0 }),
    expense('2026-01', 400), expense('2026-03', 500),
  ]);
  assert.equal(result.comparisons.length, 5);
  assert.equal(result.comparisons[0].difference, 100n);
  assert.equal(result.comparisons[0].from, '2025-10');
  assert.equal(result.comparisons[0].to, '2025-11');
  assert.equal(result.comparisons[1], null);
  assert.equal(result.comparisons[2], null);
  assert.equal(result.comparisons[3], null);
  assert.equal(result.comparisons[4], null);
  assert.equal(trend([expense('2026-01', 100), expense('2026-03', 500)]).comparisons.at(-1), null);
});

test('percentuais usam centavos inteiros e arredondam empate para longe de zero', () => {
  const result = trend([
    expense('2025-10', 8000), expense('2025-11', 8001),
    expense('2025-12', 20000), expense('2026-01', 20003),
    expense('2026-02', 20000), expense('2026-03', 19997),
  ]);
  assert.equal(formatPercentHundredths(result.comparisons[0].percentage), '+0,01%');
  assert.equal(formatPercentHundredths(result.comparisons[2].percentage), '+0,02%');
  assert.equal(formatPercentHundredths(result.comparisons[3].percentage), '-0,01%');
  assert.equal(formatPercentHundredths(result.comparisons[4].percentage), '-0,02%');
  assert.equal(formatPercentHundredths(0n), '0,00%');
  assert.equal(result.comparisons[0].difference, 1n);
  assert.equal(result.comparisons[3].difference, -3n);
});

test('mês atual marca período em andamento e comparação parcial sem projeção', () => {
  const result = trend([expense('2026-02', 100), expense('2026-03', 200)], '2026-03', '2026-03-22');
  assert.equal(result.months.at(-1).inProgress, true);
  assert.equal(result.comparisons.at(-1).partial, true);
  assert.equal(result.months.at(-2).inProgress, false);
  assert.equal(trend([], '2026-03', '2026-04-01').months.at(-1).inProgress, false);
});

test('dados que não são array e relógio inválido retornam indisponibilidade, não série vazia', () => {
  for (const entries of [null, undefined, {}, 'não carregado']) {
    assert.equal(trend(entries).status, 'entries-unavailable');
  }
  for (const today of ['', '2026-02-30', null, 42]) {
    assert.equal(trend([], '2026-03', today).status, 'clock-unavailable');
  }
});

test('interface renderiza tabela cronológica acessível, estados textuais e bloqueio de contexto', async () => {
  let source = await readFile(new URL('./ExpenseTrend.jsx', import.meta.url), 'utf8');
  source = source.replace("'react'", JSON.stringify(import.meta.resolve('react')))
    .replace("'./domain.js'", JSON.stringify(new URL('./domain.js', import.meta.url).href))
    .replace("'./expenseTrend.js'", JSON.stringify(new URL('./expenseTrend.js', import.meta.url).href));
  const compiled = await transformWithOxc(source, 'ExpenseTrend.jsx', { jsx: { runtime: 'classic' } });
  const componentUrl = `data:text/javascript;base64,${Buffer.from(compiled.code).toString('base64')}`;
  const { default: ExpenseTrend } = await import(componentUrl);
  const html = renderToStaticMarkup(React.createElement(ExpenseTrend, {
    entries: [expense('2026-02', 8000), expense('2026-03', 8001)],
    spaceId: 's', month: '2026-03', today: '2026-03-22', ready: true,
  }));
  assert.match(html, /<table>/);
  assert.match(html, /<caption>Despesas registradas por mês, em ordem cronológica/);
  assert.match(html, /scope="col"/);
  assert.match(html, /scope="row"/);
  assert.match(html, /2026/);
  assert.match(html, /em andamento/);
  assert.match(html, /comparação parcial/);
  assert.match(html, /\+0,01%/);
  assert.match(html, /inclusive registros com data futura no mês/);
  assert.match(html, /não são projeção nem total final/);
  assert.match(html, /não necessariamente representa todos os gastos/);

  const empty = renderToStaticMarkup(React.createElement(ExpenseTrend, {
    entries: [], spaceId: 's', month: '2026-03', today: '2026-04-15', ready: true,
  }));
  assert.match(empty, /nenhum lançamento; total desconhecido/);
  assert.doesNotMatch(empty, /R\$\s*0,00/);
  const locked = renderToStaticMarkup(React.createElement(ExpenseTrend, {
    entries: [expense('2026-03', 100)], spaceId: 's', month: '2026-03', today: '2026-03-22', ready: false,
  }));
  assert.match(locked, /Aguardando os dados do espaço atual/);
  assert.doesNotMatch(locked, /<table>/);

  for (const props of [
    { entries: null, spaceId: 's', month: '2026-03', today: '2026-03-22', ready: true },
    { entries: [], spaceId: 's', month: '2026-03', today: '2026-02-30', ready: true },
  ]) {
    const unavailable = renderToStaticMarkup(React.createElement(ExpenseTrend, props));
    assert.match(unavailable, /role="alert"/);
    assert.doesNotMatch(unavailable, /<table>/);
    assert.doesNotMatch(unavailable, /nenhum lançamento/);
  }

  const yearEnd = (today) => renderToStaticMarkup(React.createElement(ExpenseTrend, {
    entries: [], spaceId: 's', month: '2026-12', today, ready: true,
  }));
  assert.match(yearEnd('2026-12-31'), /dezembro de 2026<span class="trend-status"> — em andamento/);
  assert.doesNotMatch(yearEnd('2027-01-01'), /dezembro de 2026<span class="trend-status"> — em andamento/);
});
