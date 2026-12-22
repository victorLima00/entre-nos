import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';

let warningSource = await readFile(new URL('./FinancialDateWarning.jsx', import.meta.url), 'utf8');
warningSource = warningSource.replace("'react'", JSON.stringify(import.meta.resolve('react')))
  .replace("'./domain.js'", JSON.stringify(new URL('./domain.js', import.meta.url).href));
const compiledWarning = await transformWithOxc(warningSource, 'FinancialDateWarning.jsx', { jsx: { runtime: 'classic' } });
const warningUrl = `data:text/javascript;base64,${Buffer.from(compiledWarning.code).toString('base64')}`;
const { default: FinancialDateWarning } = await import(warningUrl);
let source = await readFile(new URL('./AreaOverview.jsx', import.meta.url), 'utf8');
source = source.replace("'react'", JSON.stringify(import.meta.resolve('react')))
  .replace("'./calendar.js'", JSON.stringify(new URL('./calendar.js', import.meta.url).href))
  .replace("'./domain.js'", JSON.stringify(new URL('./domain.js', import.meta.url).href))
  .replace("'./insights.js'", JSON.stringify(new URL('./insights.js', import.meta.url).href));
const compiled = await transformWithOxc(source, 'AreaOverview.jsx', { jsx: { runtime: 'classic' } });
const { default: AreaOverview } = await import(`data:text/javascript;base64,${Buffer.from(compiled.code).toString('base64')}`);

const entries = [
  { id: '1', kind: 'tarefa', title: 'Tarefa inválida', entry_date: '2026-02-30', done: false },
  { id: '2', kind: 'tarefa', title: 'Prazo confiável', entry_date: '2026-02-28', done: false },
  { id: '3', kind: 'despesa', title: 'Valor inválido', entry_date: '2026-02-30', category: 'A', amount_cents: 50000 },
  { id: '4', kind: 'despesa', title: 'Valor válido', entry_date: '2026-02-28', category: 'A', amount_cents: 1000 },
];
const render = (props) => renderToStaticMarkup(React.createElement(AreaOverview, {
  area: 'financas', entries, month: '2026-02', today: '2026-03-01', ...props,
}));

test('indicadores ignoram datas inválidas sem ocultar contagens de tarefas', () => {
  const html = render();
  assert.match(html, /Prazo confiável/);
  assert.doesNotMatch(html, /Tarefa inválida/);
  assert.match(html, /Pendentes \/ atrasadas<\/span><strong>2 \/ 1<\/strong>/);
  assert.match(html, /R\$\s*10,00/);
  assert.doesNotMatch(html, /R\$\s*510,00/);
});

test('relógio inválido mostra erro, sem informar zero atrasadas ou ausência de prazos', () => {
  const html = render({ today: '' });
  assert.match(html, /role="alert"/);
  assert.match(html, /data local é inválida/);
  assert.match(html, /indisponível/);
  assert.doesNotMatch(html, /Nenhuma tarefa pendente vencida/);
  assert.doesNotMatch(html, /Prazo confiável/);
});

test('mês indisponível não apresenta valores mensais vazios como resultados', () => {
  const html = render({ today: '', month: '' });
  assert.match(html, /Não foi possível determinar o mês/);
  assert.doesNotMatch(html, /Não há despesas registradas neste mês/);
  assert.doesNotMatch(html, /Despesas no mês anterior/);
});

test('aviso mostra quantidade e valor excluído sem atribuir lançamento a mês', () => {
  const html = renderToStaticMarkup(React.createElement(FinancialDateWarning, { entries }));
  assert.match(html, /1 lançamento\(s\) financeiro\(s\) com data inválida ou ausente/);
  assert.match(html, /não foram atribuídos a nenhum mês/);
  assert.match(html, /Despesas excluídas: 1 · Valor: R\$\s*500,00/);
  const overview = render({ month: '2027-01' });
  assert.match(overview, /Não há despesas com data válida neste mês/);
  assert.doesNotMatch(overview, /Não há despesas registradas neste mês/);
  assert.doesNotMatch(overview, /lançamento\(s\) financeiro\(s\) com data inválida/);
});

test('aviso separa tipos, não inventa soma e não aparece quando todas as datas são válidas', () => {
  const mixed = [
    { kind: 'receita', entry_date: 'inválida', amount_cents: '12345' },
    { kind: 'despesa', entry_date: null, amount_cents: null },
    { kind: 'tarefa', entry_date: null },
  ];
  const html = renderToStaticMarkup(React.createElement(FinancialDateWarning, { entries: mixed }));
  assert.match(html, /2 lançamento\(s\) financeiro\(s\)/);
  assert.match(html, /Receitas excluídas: 1 · Valor: R\$\s*123,45/);
  assert.match(html, /Despesas excluídas: 1 · Valor: indisponível/);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(FinancialDateWarning, { entries: [{ kind: 'despesa', entry_date: '2026-02-28', amount_cents: 1 }] })),
    /lançamento\(s\) financeiro\(s\) com data inválida/);
  assert.doesNotMatch(render({ area: 'trabalho', entries: mixed }), /lançamento\(s\) financeiro\(s\) com data inválida/);
});

test('indicadores financeiros com data válida e valor inválido não calculam nem quebram', () => {
  const html = render({ entries: [
    { id: '1', kind: 'despesa', title: 'Inválido', entry_date: '2026-02-01', amount_cents: 1.1 },
    { id: '2', kind: 'despesa', title: 'Válido', entry_date: '2026-02-02', amount_cents: 1000 },
  ] });
  assert.match(html, /Variação das despesas<\/span><strong>Valor indisponível/);
  assert.match(html, /Valores indisponíveis: há despesa com valor inválido neste mês/);
  assert.doesNotMatch(html, /R\$\s*10,01/);
});
