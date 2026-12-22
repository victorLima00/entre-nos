import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithOxc } from 'vite';
import { civilToday, groupPendingTasks, pendingDataReady, planPendingNavigation, validateEntriesSpace, watchCivilDay } from './pendingTasks.js';
import { areas, currency, entryAmountLabel, financialCents, localDate, totals } from './domain.js';
import { isCalendarDate } from './calendar.js';
import { entriesCsv, filterEntries, InvalidCsvFinancialValue, upcomingTasks } from './insights.js';

const task = (id, area, entry_date, extra = {}) => ({ id, area, entry_date, space_id: 's', kind: 'tarefa', done: false, title: id, ...extra });

test('grupos usam datas civis, inclusive viradas, ano bissexto e limites +6/+7', () => {
  for (const [today, dates] of [
    ['2026-12-27', ['2026-12-26', '2026-12-27', '2026-12-28', '2027-01-02', '2027-01-03']],
    ['2024-02-27', ['2024-02-26', '2024-02-27', '2024-02-28', '2024-03-04', '2024-03-05']],
    ['9999-12-31', ['9999-12-30', '9999-12-31', null, null, null]],
  ]) {
    const entries = dates.flatMap((date, index) => date ? [task(String(index), 'trabalho', date)] : []);
    const groups = groupPendingTasks(entries, today, 's');
    assert.deepEqual(groups.overdue.map((x) => x.id), ['0']);
    assert.deepEqual(groups.today.map((x) => x.id), ['1']);
    assert.deepEqual(groups.soon.map((x) => x.id), dates[2] ? ['2', '3'] : []);
    assert.deepEqual(groups.future.map((x) => x.id), dates[4] ? ['4'] : []);
  }
  assert.throws(() => groupPendingTasks([], '2026-02-30'), RangeError);
});

test('somente pendentes das quatro áreas, sem data e inválidas separadas, sem mutar entrada', () => {
  const entries = [
    task('a', 'financas', null), task('b', 'casamento', ''),
    task('c', 'apartamento', '2025-02-29'), task('d', 'trabalho', '2026-1-01'),
    task('e', 'trabalho', '2026-01-01', { done: true }),
    task('f', 'trabalho', '2026-01-01', { kind: 'nota' }),
    task('g', 'outra', '2026-01-01'), task('h', 'toString', '2026-01-01'),
  ];
  const before = structuredClone(entries);
  const groups = groupPendingTasks(entries, '2026-01-01', 's');
  assert.deepEqual(groups.undated.map((x) => x.id), ['b', 'a']);
  assert.deepEqual(groups.invalid.map((x) => x.id), ['c', 'd']);
  assert.equal(Object.values(groups).flat().length, 4);
  assert.deepEqual(entries, before);
});

test('ordenação determinística por data, área, título e ID mesmo com títulos repetidos', () => {
  const entries = [
    task('2', 'trabalho', '2026-01-02', { title: 'Igual' }),
    task('1', 'trabalho', '2026-01-02', { title: 'Igual' }),
    task('3', 'trabalho', '2026-01-01', { title: 'Z' }),
    task('4', 'casamento', '2026-01-02', { title: 'Z' }),
    task('5', 'casamento', '2026-01-02', { title: 'A' }),
  ];
  const ids = (input) => groupPendingTasks(input, '2025-12-31', 's').soon.map((item) => item.id);
  assert.deepEqual(ids(entries), ['3', '5', '4', '1', '2']);
  assert.deepEqual(ids([...entries].reverse()), ids(entries));
});

test('colação pt-BR ignora caixa e acentos; grupos sem data e inválidos ignoram valor da data', () => {
  const entries = [
    task('2', 'trabalho', null, { title: 'Árvore' }),
    task('1', 'trabalho', '', { title: 'arvore' }),
    task('3', 'apartamento', null, { title: 'Z' }),
    task('4', 'trabalho', 42, { title: 'Árvore' }),
    task('5', 'trabalho', '   ', { title: 'arvore' }),
    task('6', 'casamento', {}, { title: 'Z' }),
    task('7', 'financas', '2026-03-01', { space_id: 'outro' }),
  ];
  const before = structuredClone(entries);
  const groups = groupPendingTasks(entries, '2026-03-01', 's');
  assert.deepEqual(groups.undated.map((x) => x.id), ['3', '1', '2']);
  assert.deepEqual(groups.invalid.map((x) => x.id), ['6', '4', '5']);
  assert.equal(Object.values(groups).flat().length, 6);
  assert.deepEqual(entries, before);
  assert.deepEqual(totals(entries, '2026-03'), { income: 0n, expense: 0n });
  assert.doesNotThrow(() => upcomingTasks(entries, '2026-03-01'));
  assert.equal(upcomingTasks(entries, ''), null);
});

test('atualiza data civil à meia-noite, no foco e ao retornar à aba; limpa observadores', () => {
  let time = new Date(2026, 11, 31, 23, 59, 59);
  let timeout, delay, cancelled = 0;
  const listeners = {};
  const target = (prefix) => ({
    addEventListener: (name, fn) => { listeners[prefix + name] = fn; },
    removeEventListener: (name) => { delete listeners[prefix + name]; },
  });
  const doc = { ...target('d'), visibilityState: 'visible' };
  const win = target('w');
  const seen = [];
  const stop = watchCivilDay({ now: () => time, schedule: (fn, ms) => { timeout = fn; delay = ms; return 1; },
    cancel: () => { cancelled += 1; }, document: doc, window: win, update: (date) => seen.push(date) });
  assert.equal(delay, 1000);
  assert.deepEqual(seen, ['2026-12-31']);
  time = new Date(2027, 0, 1, 0, 0, 0);
  timeout();
  assert.equal(seen.at(-1), '2027-01-01');
  time = new Date(2027, 0, 2, 12);
  listeners.wfocus();
  assert.equal(seen.at(-1), '2027-01-02');
  time = new Date(2027, 0, 3, 12);
  listeners.dvisibilitychange();
  assert.equal(seen.at(-1), '2027-01-03');
  assert.equal(civilToday(new Date(NaN)), '');
  stop();
  assert.deepEqual(Object.keys(listeners), []);
  assert.ok(cancelled >= 4);
});

test('somente dados prontos da sessão, usuário, espaço e geração atuais ficam disponíveis', () => {
  const session = { user: { id: 'u' } };
  const base = { active: true, session, status: 'ready', spaceId: 's', dataSpaceId: 's',
    dataUserId: 'u', dataContext: { session, version: 3, generation: 2 }, version: 3, generation: 2, loading: false };
  assert.equal(pendingDataReady(base), true);
  for (const change of [
    { active: false }, { session: null }, { status: 'loading' }, { loading: true },
    { spaceId: 'outro' }, { dataUserId: 'outro' }, { version: 4 }, { generation: 3 },
    { session: { user: { id: 'u' } } }, { dataContext: null },
  ]) assert.equal(pendingDataReady({ ...base, ...change }), false);
});

test('falha fechada ao carregar página com registro de outro espaço', () => {
  assert.doesNotThrow(() => validateEntriesSpace([task('1', 'financas', null)], 's'));
  assert.throws(() => validateEntriesSpace([task('1', 'financas', null), task('2', 'trabalho', null, { space_id: 'outro' })], 's'), /espaço/);
  assert.throws(() => validateEntriesSpace(null, 's'), /espaço/);
});

test('navegação usa ID exato, preserva mesma área e confirma descarte antes de qualquer ação', () => {
  const entries = [task('id-1', 'trabalho', null, { title: 'Igual' }), task('id-2', 'casamento', null, { title: 'Igual' })];
  const baseline = { kind: 'tarefa', title: '', category: '', details: '', entry_date: '', amount: '', finance_account_id: '' };
  const input = { entries, id: 'id-2', area: 'trabalho', spaceId: 's', editing: null, form: baseline, baseline };
  let confirmations = 0;
  const deny = () => { confirmations += 1; return false; };
  assert.equal(planPendingNavigation({ ...input, id: 'id' , confirmDiscard: deny }), null);
  assert.deepEqual(planPendingNavigation({ ...input, confirmDiscard: deny }), { id: 'id-2', area: 'casamento', resetForm: true });
  assert.equal(confirmations, 0);
  assert.deepEqual(planPendingNavigation({ ...input, editing: 'id-1', confirmDiscard: deny }), { id: 'id-2', area: 'casamento', resetForm: true });
  assert.equal(planPendingNavigation({ ...input, form: { ...baseline, details: 'rascunho' }, confirmDiscard: deny }), null);
  assert.equal(planPendingNavigation({ ...input, otherDraftsPossible: true, confirmDiscard: deny }), null);
  assert.equal(confirmations, 2);
  assert.deepEqual(planPendingNavigation({ ...input, form: { ...baseline, title: 'alterado' }, confirmDiscard: () => true }),
    { id: 'id-2', area: 'casamento', resetForm: true });
  assert.deepEqual(planPendingNavigation({ ...input, id: 'id-1', editing: 'id-1', confirmDiscard: deny }),
    { id: 'id-1', area: 'trabalho', resetForm: false });
  assert.equal(confirmations, 2);
});

test('painel entrega o ID exato do botão sem operações de leitura ou escrita', async () => {
  const react = `export const useState = (init) => [typeof init === 'function' ? init() : init, () => {}]; export const useEffect = () => {}; export default { createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } }) };`;
  const url = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  let source = await readFile(new URL('./PendingTasks.jsx', import.meta.url), 'utf8');
  source = source.replace("'react'", JSON.stringify(url(react)))
    .replace("'./domain.js'", JSON.stringify(new URL('./domain.js', import.meta.url).href))
    .replace("'./pendingTasks.js'", JSON.stringify(new URL('./pendingTasks.js', import.meta.url).href));
  const compiled = await transformWithOxc(source, 'PendingTasks.jsx', { jsx: { runtime: 'classic' } });
  const { default: Panel } = await import(url(compiled.code));
  let selected;
  const tree = Panel({ entries: [task('primeiro', 'trabalho', null, { title: 'Mesmo' }), task('segundo', 'trabalho', null, { title: 'Mesmo' })],
    spaceId: 's', spaceName: 'Teste', onNavigate: (id) => { selected = id; }, disabled: false });
  const buttons = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'button') buttons.push(node);
    for (const child of node.props?.children || []) visit(child);
  }
  visit(tree);
  assert.equal(buttons.length, 2);
  buttons[1].props.onClick();
  assert.equal(selected, 'segundo');
});

test('navegação pelo painel para Finanças usa o mesmo carregamento automático da navegação normal', async () => {
  const file = await readFile(new URL('./main.jsx', import.meta.url), 'utf8');
  const start = file.indexOf('function App() {');
  const end = file.indexOf('\ncreateRoot(', start);
  assert.ok(start >= 0 && end > start);
  const globals = `const { React, useState, useRef, useEffect, areas, localDate, isCalendarDate, pendingDataReady,
    planPendingNavigation, client, financeAccountsEnabled, loadFinanceAccounts, roleLabels, kindLabels,
    totals, currency, entryAmountLabel, financialCents, entriesCsv, InvalidCsvFinancialValue, filterEntries, PendingTasks, CsvImport, FinanceAccounts, AreaOverview, FinancialDateWarning,
    MonthlyCalendar, CalendarExport, suggestedCategories, ExpenseTrend } = globalThis.__pendingAppTest;`;
  const compiled = await transformWithOxc(`${globals}\n${file.slice(start, end)}\nexport default App;`,
    'App.jsx', { jsx: { runtime: 'classic' } });
  const url = `data:text/javascript;base64,${Buffer.from(compiled.code).toString('base64')}`;

  function harness({ initialArea = 'trabalho', targetArea = 'financas', date = null, extraEntries = [], filters = { query: '', kind: 'todos', status: 'todos' } } = {}) {
    const session = { user: { id: 'u', email: 'teste@example.invalid' } };
    const entry = task('id-financas', targetArea, date);
    const form = { kind: 'tarefa', title: '', category: '', details: '', entry_date: '', amount: '', finance_account_id: '' };
    const states = [
      { session, loading: false, recovery: 'none' }, [{ id: 's', name: 'Teste', role: 'editor' }], [], 's',
      initialArea, [entry, ...extraEntries], 'ready', 's', 'u', { session, version: 0, generation: 0 },
      [], [], 0, false, false, '', '', false, '', '', 'viewer', '2026-12', null,
      filters, form, null, 0,
      { status: 'idle', spaceId: '', userId: '', items: [] }, '2026-12-22',
    ];
    let stateIndex = 0, refIndex = 0, effectIndex = 0, reads = 0;
    const refs = [], effects = [];
    const PendingTasks = () => null;
    const FinanceAccounts = () => null;
    const CsvImport = () => null;
    const FinancialDateWarning = () => null;
    const ExpenseTrend = () => null;
    const stub = () => null;
    const scope = {
      React: { createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } }) },
      useState: () => { const i = stateIndex++; return [states[i], (value) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
      useRef: (initial) => refs[refIndex++] ||= { current: initial },
      useEffect: (effect, deps) => {
        const i = effectIndex++;
        if (i !== 3 && i !== 6) return; // O relógio usa DOM real; testar também a recuperação de mês vazio.
        if (!effects[i] || deps.some((value, index) => value !== effects[i].deps[index])) {
          effects[i]?.cleanup?.();
          effects[i] = { deps, cleanup: effect() };
        }
      },
      areas, localDate, isCalendarDate, pendingDataReady, planPendingNavigation, client: {}, financeAccountsEnabled: true,
      loadFinanceAccounts: async () => { reads += 1; return { accounts: [] }; },
      roleLabels: {}, kindLabels: {}, totals, currency, entryAmountLabel, financialCents,
      entriesCsv, InvalidCsvFinancialValue, filterEntries, PendingTasks, FinanceAccounts, CsvImport, AreaOverview: stub, FinancialDateWarning, MonthlyCalendar: stub,
      CalendarExport: stub, suggestedCategories: { financas: [], trabalho: [], casamento: [], apartamento: [] },
      ExpenseTrend,
    };
    function render(App) {
      globalThis.__pendingAppTest = scope;
      stateIndex = 0; refIndex = 0; effectIndex = 0;
      return App();
    }
    return { render, PendingTasks, FinanceAccounts, CsvImport, FinancialDateWarning, ExpenseTrend, reads: () => reads, states };
  }
  function find(node, predicate) {
    if (!node || typeof node !== 'object') return undefined;
    if (predicate(node)) return node;
    for (const child of node.props?.children || []) {
      const found = find(child, predicate);
      if (found) return found;
    }
  }
  function count(node, predicate) {
    if (!node || typeof node !== 'object') return 0;
    return (predicate(node) ? 1 : 0) + (node.props?.children || []).reduce((sum, child) => sum + count(child, predicate), 0);
  }
  const panelHarness = harness();
  globalThis.__pendingAppTest = {};
  // As dependências são capturadas na importação, portanto cada harness precisa de módulo próprio.
  globalThis.__pendingAppTest = (() => {
    const h = panelHarness;
    // Ativa o escopo antes da importação sem renderizar.
    h.render(() => null);
    return globalThis.__pendingAppTest;
  })();
  const { default: App } = await import(url);
  let tree = panelHarness.render(App);
  assert.equal(panelHarness.reads(), 0, 'abrir o painel não consulta contas');
  find(tree, (node) => node.type === panelHarness.PendingTasks).props.onNavigate('id-financas');
  tree = panelHarness.render(App);
  assert.equal(panelHarness.reads(), 1, 'entrada em Finanças dispara o efeito existente');
  assert.ok(find(tree, (node) => node.type === panelHarness.FinanceAccounts));

  const normalHarness = harness();
  normalHarness.render(() => null);
  const { default: NormalApp } = await import(`${url}#normal`);
  tree = normalHarness.render(NormalApp);
  const financeButton = find(tree, (node) => node.type === 'button'
    && node.props.className?.includes('nav-item') && node.props.children.includes('Finanças'));
  assert.ok(financeButton);
  financeButton.props.onClick();
  tree = normalHarness.render(NormalApp);
  assert.equal(normalHarness.reads(), 1);
  assert.ok(find(tree, (node) => node.type === normalHarness.FinanceAccounts));

  const amounts = harness({ initialArea: 'financas', extraEntries: [
    { id: 'fracao', title: 'Fracionário', space_id: 's', area: 'financas', kind: 'despesa', entry_date: '2026-02-30', amount_cents: 1.1 },
    { id: 'fracao-data', title: 'Fracionário com data válida', space_id: 's', area: 'financas', kind: 'despesa', entry_date: '2026-12-01', amount_cents: 1.1 },
    { id: 'grande', title: 'Impreciso', space_id: 's', area: 'financas', kind: 'receita', entry_date: null, amount_cents: Number.MAX_SAFE_INTEGER + 1 },
    { id: 'limite', title: 'Limite válido', space_id: 's', area: 'financas', kind: 'receita', entry_date: null, amount_cents: '9000000000000' },
    { id: 'normal', title: 'Valor comum', space_id: 's', area: 'financas', kind: 'despesa', entry_date: null, amount_cents: 1234 },
    { id: 'zero', title: 'Zero inválido', space_id: 's', area: 'financas', kind: 'receita', entry_date: null, amount_cents: 0 },
  ] });
  amounts.render(() => null);
  const { default: AmountsApp } = await import(`${url}#amounts`);
  tree = amounts.render(AmountsApp);
  const trendNode = find(tree, (node) => node.type === amounts.ExpenseTrend);
  assert.equal(trendNode.props.ready, true, 'o relatório recebe somente o estado pronto do contexto atual');
  assert.equal(trendNode.props.spaceId, 's');
  const monthInput = find(tree, (node) => node.type === 'input' && node.props.type === 'month');
  monthInput.props.onChange({ target: { value: '2026-10' } });
  amounts.states[28] = '2027-01-01';
  tree = amounts.render(AmountsApp);
  const afterRollover = find(tree, (node) => node.type === amounts.ExpenseTrend);
  assert.equal(afterRollover.props.month, '2026-10', 'a virada não altera o mês explicitamente selecionado');
  assert.equal(afterRollover.props.today, '2027-01-01', 'a data local atualiza o indicador do mês em andamento');

  const recovering = harness({ initialArea: 'financas' });
  recovering.render(() => null);
  const { default: RecoveryApp } = await import(`${url}#month-recovery`);
  recovering.states[21] = '';
  recovering.states[28] = '';
  recovering.render(RecoveryApp);
  assert.equal(recovering.states[21], '', 'relógio inválido mantém mês vazio sem fabricar seleção');
  recovering.states[28] = '2027-01-01';
  let recoveryTree = recovering.render(RecoveryApp);
  assert.equal(recovering.states[21], '2027-01', 'mês vazio recupera-se quando a data local volta a ser válida');
  recoveryTree = recovering.render(RecoveryApp);
  const recoveredTrend = find(recoveryTree, (node) => node.type === recovering.ExpenseTrend);
  assert.equal(recoveredTrend.props.month, '2027-01');
  const text = (node) => typeof node === 'string' || typeof node === 'number' ? String(node)
    : (node?.props?.children || []).map(text).join('');
  const article = (title) => find(tree, (node) => node.type === 'article'
    && Boolean(find(node, (child) => child.type === 'h3' && text(child) === title)));
  for (const title of ['Fracionário', 'Fracionário com data válida', 'Impreciso', 'Zero inválido']) {
    assert.match(text(article(title)), /Valor indisponível/, title);
  }
  assert.match(text(article('Valor comum')), /−R\$\s*12,34/);
  assert.match(text(article('Limite válido')), /\+R\$\s*90\.000\.000\.000,00/);
  assert.match(text(tree), /Valor indisponível/, 'o resumo também é seguro com data válida');
  find(article('Fracionário'), (node) => node.type === 'button' && text(node) === 'Editar').props.onClick();
  assert.equal(amounts.states[22], null, 'valor inválido não entra no formulário para ser arredondado');
  assert.match(amounts.states[15], /valor.*inválido/);

  const savedGlobals = { window: globalThis.window, document: globalThis.document, URL: globalThis.URL, Blob: globalThis.Blob };
  let blobs = 0, links = 0, clicks = 0, csvContent = '';
  globalThis.Blob = class {
    constructor(parts) { blobs += 1; csvContent = parts.join(''); }
  };
  globalThis.URL = { createObjectURL: () => 'blob:ficticio', revokeObjectURL: () => {} };
  globalThis.document = { createElement: () => { links += 1; return { click: () => { clicks += 1; } }; } };
  globalThis.window = { setTimeout: (callback) => callback() };
  try {
    find(tree, (node) => node.type === 'button' && text(node) === 'Exportar CSV do espaço').props.onClick();
    assert.equal(blobs, 0);
    assert.equal(links, 0);
    assert.equal(clicks, 0);
    assert.match(amounts.states[15], /valor inválido.*Nenhum arquivo foi baixado/);
    tree = amounts.render(AmountsApp);
    assert.ok(find(tree, (node) => node.props?.role === 'alert' && /valor inválido/.test(text(node))));
    assert.equal(amounts.states[16], '', 'falha não exibe sucesso anterior');

    const exportable = harness({ initialArea: 'trabalho', targetArea: 'trabalho',
      filters: { query: 'nenhuma correspondência', kind: 'nota', status: 'todos' },
      extraEntries: [{ id: 'outro', title: 'Máximo', space_id: 's', area: 'financas', kind: 'receita',
        entry_date: '2026-01-01', amount_cents: '9000000000000' }] });
    exportable.render(() => null);
    const { default: ExportApp } = await import(`${url}#export`);
    const exportTree = exportable.render(ExportApp);
    find(exportTree, (node) => node.type === 'button' && text(node) === 'Exportar CSV do espaço').props.onClick();
    assert.equal(blobs, 1);
    assert.equal(links, 1);
    assert.equal(clicks, 1);
    assert.match(csvContent, /"90000000000,00"/, 'inclui valor exato de outra área, apesar dos filtros');
    assert.match(exportable.states[16], /Exportação iniciada/);
  } finally {
    Object.assign(globalThis, savedGlobals);
  }

  const savedWindow = globalThis.window;
  let confirms = 0;
  globalThis.window = { confirm: () => { confirms += 1; return false; } };
  try {
    const h = harness({ initialArea: 'financas', targetArea: 'trabalho', date: 42,
      extraEntries: [{ id: 'gasto', space_id: 's', area: 'financas', kind: 'despesa', entry_date: '2026-02-30', amount_cents: 500 }],
      filters: { query: 'oculto', kind: 'nota', status: 'todos' } });
    h.render(() => null);
    const { default: FinanceApp } = await import(`${url}#finance`);
    tree = h.render(FinanceApp);
    const financialWarning = find(tree, (node) => node.type === h.FinancialDateWarning);
    assert.deepEqual(financialWarning.props.entries.map((entry) => entry.id), ['gasto'], 'aviso não depende dos filtros e usa só a área ativa');
    assert.equal(count(tree, (node) => node.type === h.FinancialDateWarning), 1, 'o resumo monta um único aviso');
    const accountNode = find(tree, (node) => node.type === h.FinanceAccounts);
    const csvNode = find(tree, (node) => node.type === h.CsvImport);
    csvNode.props.ref.current = { hasUnsavedChanges: () => true };
    accountNode.props.ref.current = { isNavigationBlocked: () => false, hasUnsavedChanges: () => false };
    h.states[12] = 1;
    tree = h.render(FinanceApp);
    const hidden = find(tree, (node) => node.type === 'div' && node.props.hidden === true);
    assert.ok(hidden, 'recarga oculta dados anteriores sem desmontar os formulários');
    assert.ok(find(hidden, (node) => node.type === h.CsvImport));
    assert.ok(find(hidden, (node) => node.type === h.FinanceAccounts));
    h.states[12] = 0;
    tree = h.render(FinanceApp);
    const spaceLabel = find(tree, (node) => node.type === 'label' && node.props.children.includes('Espaço'));
    find(spaceLabel, (node) => node.type === 'select').props.onChange({ target: { value: 'outro' } });
    assert.equal(confirms, 1, 'troca de espaço protege a prévia');
    assert.equal(h.states[3], 's');
    const normalWork = find(tree, (node) => node.type === 'button'
      && node.props.className?.includes('nav-item') && node.props.children.includes('Trabalho'));
    normalWork.props.onClick();
    assert.equal(confirms, 2, 'navegação comum protege a prévia');
    assert.equal(h.states[4], 'financas');
    find(tree, (node) => node.type === h.PendingTasks).props.onNavigate('id-financas');
    assert.equal(confirms, 3);
    assert.equal(h.states[4], 'financas');
    assert.equal(h.states[23].query, 'oculto');
    accountNode.props.ref.current = { isNavigationBlocked: () => true, hasUnsavedChanges: () => true };
    find(tree, (node) => node.type === h.PendingTasks).props.onNavigate('id-financas');
    assert.equal(confirms, 3, 'operação em voo bloqueia sem oferecer descarte');
    assert.equal(h.states[4], 'financas');
    assert.match(h.states[15], /resultado incerto/);
    csvNode.props.ref.current = { hasUnsavedChanges: () => false };
    accountNode.props.ref.current = { isNavigationBlocked: () => false, hasUnsavedChanges: () => false };
    find(tree, (node) => node.type === h.PendingTasks).props.onNavigate('id-financas');
    assert.equal(confirms, 3, 'sem rascunho não pede confirmação');
    assert.equal(h.states[4], 'trabalho');
    assert.equal(h.states[23].query, '');
    assert.match(h.states[16], /Filtros limpos/);
    tree = h.render(FinanceApp);
    assert.ok(find(tree, (node) => node.type === 'p' && node.props.children.includes(' · Data inválida')));
    find(tree, (node) => node.type === h.PendingTasks).props.onNavigate('ausente');
    assert.match(h.states[15], /não está disponível/);
  } finally {
    globalThis.window = savedWindow;
  }
  delete globalThis.__pendingAppTest;
});
