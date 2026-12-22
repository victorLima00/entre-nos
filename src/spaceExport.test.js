import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { exportSpace } from './spaceExport.js';

// Exclusivamente dados e API fictícios. Exportação parcial sem snapshot:
// não é backup, não promete restauração/completude e RLS pode ocultar linhas.
const uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const spaceId = uuid(1);
const userId = uuid(2);
const created = '2026-12-22T12:30:45.123456+00:00';
const common = (n) => ({ id: uuid(n), space_id: spaceId, created_by: userId, created_at: created });
const fixture = () => ({
  entries: [
    { ...common(10), area: 'financas', kind: 'despesa', title: '=1+1', category: 'a;"b"\nlinha',
      details: '  @texto', entry_date: '2024-02-29', amount_cents: 9000000000000, done: false, finance_account_id: uuid(20) },
    { ...common(11), area: 'casamento', kind: 'nota', title: 'Nota', category: '', details: '',
      entry_date: null, amount_cents: null, done: false, finance_account_id: null },
  ],
  finance_accounts: [
    { ...common(20), name: 'Arquivada', type: 'poupanca', institution: '', archived_at: created },
    { ...common(21), name: 'Ativa', type: 'dinheiro', institution: 'Banco', archived_at: null },
  ],
  suppliers: [
    { ...common(30), area: 'casamento', name: 'Fornecedor' },
    { ...common(31), area: 'apartamento', name: 'Sem proposta' },
  ],
  supplier_proposals: [
    { ...common(40), area: 'casamento', supplier_id: uuid(30), description: 'Zero', amount_cents: 0, valid_until: '2026-12-22' },
    { ...common(41), area: 'casamento', supplier_id: uuid(30), description: 'Ausente', amount_cents: null, valid_until: null },
  ],
});

function fake(data = fixture()) {
  const state = {
    data: structuredClone(data), calls: [], pageSize: 1, role: 'owner', token: 'token-ficticio',
    sessionUser: userId, verifiedUser: userId, onCall: () => {}, failTable: null,
    failPage: null, sessionError: false, userError: false, memberError: false, alterPage: null,
  };
  const invoke = async (call) => {
    state.calls.push(call);
    state.onCall(call, state);
    if (call.kind === 'session') return state.sessionError ? { error: {} }
      : { data: { session: state.sessionUser ? { user: { id: state.sessionUser }, access_token: state.token } : null } };
    if (call.kind === 'user') return state.userError ? { error: {} } : { data: { user: state.verifiedUser ? { id: state.verifiedUser } : null } };
    if (call.table === 'space_members') return state.memberError ? { error: {} } : { data: state.role ? { role: state.role } : null };
    if (state.failTable === call.table && (state.failPage === null || state.failPage === call.cursor)) return { error: { code: '42501' } };
    let rows = state.data[call.table]
      .filter((row) => row.space_id === call.spaceId && (!call.cursor || row.id > call.cursor))
      .sort((a, b) => a.id.localeCompare(b.id)).slice(0, Math.min(state.pageSize, call.limit));
    if (state.alterPage) rows = state.alterPage(call, structuredClone(rows));
    return { data: rows };
  };
  const client = {
    auth: { getSession: () => invoke({ kind: 'session' }), getUser: () => invoke({ kind: 'user' }) },
    from(table) {
      const call = { kind: 'query', table, cursor: null };
      const query = {
        select(value) { call.columns = value; return this; },
        eq(key, value) { call[key === 'space_id' ? 'spaceId' : key] = value; return this; },
        order(key, value) { call.order = [key, value]; return this; },
        limit(value) { call.limit = value; return this; },
        gt(key, value) { assert.equal(key, 'id'); call.cursor = value; return this; },
        maybeSingle() { return invoke(call); },
        then(resolve, reject) { return invoke(call).then(resolve, reject); },
      };
      return query;
    },
  };
  return { client, state };
}

const run = (client, overrides = {}) => exportSpace(client, { spaceId, userId, isCurrent: () => true, ...overrides });

// Leitor de CSV com células entre aspas, CRLF e quebras/aspas internas.
function parseCsv(csv) {
  assert.ok(csv.startsWith('\uFEFF'));
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 1; i < csv.length; i++) {
    const c = csv[i];
    if (quoted && c === '"' && csv[i + 1] === '"') { cell += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (!quoted && c === ';') { row.push(cell); cell = ''; }
    else if (!quoted && c === '\r' && csv[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
    else cell += c;
  }
  assert.equal(quoted, false);
  row.push(cell);
  rows.push(row);
  return rows;
}

test('JSON e CSV versionados preservam quatro coleções, contas arquivadas, centavos e avisos', async () => {
  const { client, state } = fake();
  const result = await run(client);
  assert.deepEqual(Object.keys(result).sort(), ['csv', 'json']);
  const data = JSON.parse(result.json);
  assert.equal(data.format, 'entre-nos-space-v2');
  assert.equal(data.metadata.scope, 'partial');
  assert.equal(data.metadata.snapshot, false);
  assert.equal(data.metadata.backup, false);
  assert.equal(data.metadata.restoration_guaranteed, false);
  assert.equal(data.metadata.completeness_guaranteed, false);
  assert.match(data.metadata.warning, /RLS.*backup/);
  assert.equal(data.finance_accounts[0].archived_at, created);
  assert.equal(data.entries[0].amount_cents, '9000000000000');
  assert.equal(data.entries[1].amount_cents, null);
  assert.deepEqual(data.supplier_proposals.map((r) => r.amount_cents), ['0', null]);
  assert.equal(data.entries[0].entry_date, '2024-02-29');
  assert.equal(data.suppliers[1].name, 'Sem proposta');
  assert.ok(Number.isFinite(Date.parse(data.exported_at)));
  const csv = parseCsv(result.csv);
  assert.deepEqual(csv[0], ['format', 'record_type', 'space_id', 'area', 'id', 'supplier_id', 'data_json']);
  assert.deepEqual(csv.map((r) => r[1]).slice(1), ['metadata', 'entry', 'entry', 'finance_account',
    'finance_account', 'supplier', 'supplier', 'supplier_proposal', 'supplier_proposal']);
  assert.equal(JSON.parse(csv[1][6]).snapshot, false);
  assert.deepEqual(JSON.parse(csv[2][6]), data.entries[0]);
  assert.equal(JSON.parse(csv.at(-2)[6]).amount_cents, '0');
  assert.equal(JSON.parse(csv.at(-1)[6]).amount_cents, null);
  assert.match(result.csv, /a;\\?""b\\?""/);
  for (const row of csv.slice(1)) for (const cell of row) assert.doesNotMatch(cell, /^[\t\r\n]|^\s*[=+\-@]/);
  for (const table of Object.keys(state.data)) {
    const calls = state.calls.filter((call) => call.table === table);
    assert.equal(calls.length, 3, `${table} continua mesmo com páginas curtas até página vazia`);
    assert.equal(calls.at(-1).cursor, state.data[table].at(-1).id);
    assert.equal(calls[0].spaceId, spaceId);
    assert.deepEqual(calls[0].order, ['id', { ascending: true }]);
  }
  assert.match(state.calls.find((c) => c.table === 'entries').columns, /finance_account_id/);
  assert.equal(state.calls.filter((c) => c.table === 'space_members').length, 2);
  assert.equal(state.calls.filter((c) => c.kind === 'user').length, 2);
});

test('preserva textos e datas extremos aceitos pelo schema real em PostgreSQL isolado', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      set timezone='Europe/Paris';
    `);
    const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
    await db.exec(schema.replace('create extension if not exists pgcrypto;', ''));
    await db.exec(await readFile(new URL('../supabase/migrations/20261222090000_finance_accounts.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261222093000_suppliers.sql', import.meta.url), 'utf8'));
    await db.query('insert into auth.users(id) values ($1)', [userId]);
    await db.query("insert into public.spaces(id,name,owner_id) values ($1,'Espaço fictício',$2)", [spaceId, userId]);

    const titles = ['\t', '\n', '\u00a0', '\ufeff', ' '.repeat(130) + 'X' + ' '.repeat(140), ' \t '];
    const dates = ['infinity', '-infinity', '0001-02-29 BC', '10000-01-01', '2024-02-29', null];
    const timestamps = ['infinity', '-infinity', '0001-01-01 01:02:03+00 BC',
      '10000-01-01 01:02:03+00', '1800-01-01 01:02:03+00', '2026-01-01 00:00:00+00'];
    for (let i = 0; i < titles.length; i++) {
      await db.query(`insert into public.entries(id,space_id,area,kind,title,entry_date,created_by,created_at)
        values ($1,$2,'trabalho','nota',$3,$4::date,$5,$6::timestamptz)`,
      [uuid(100 + i), spaceId, titles[i], dates[i], userId, timestamps[i]]);
    }
    await db.query(`insert into public.finance_accounts(id,space_id,name,type,created_by,created_at,archived_at)
      values ($1,$2,'Conta','dinheiro',$3,'-infinity','infinity')`, [uuid(20), spaceId, userId]);
    await db.query(`insert into public.suppliers(id,space_id,area,name,created_by,created_at)
      values ($1,$2,'casamento',$3,$4,'infinity')`, [uuid(30), spaceId, '\u0085', userId]);
    await db.query(`insert into public.supplier_proposals(id,space_id,area,supplier_id,description,amount_cents,created_by,created_at)
      values ($1,$2,'casamento',$3,$4,0,$5,'-infinity')`, [uuid(40), spaceId, uuid(30), '\u0085', userId]);
    const data = {};
    for (const table of ['entries', 'finance_accounts', 'suppliers', 'supplier_proposals']) {
      data[table] = (await db.query(`select to_json(t) as row from public.${table} t order by id`)).rows.map((r) => r.row);
    }
    assert.match(data.entries[4].created_at, /[+-]\d{2}:\d{2}:\d{2}$/);
    await db.exec("set timezone='UTC'");
    const extremes = [
      [uuid(106), 'Mínimo', '4714-11-24 BC', '4714-11-24 00:00:00+00 BC'],
      [uuid(107), 'Máximo', '5874897-12-31', '294276-12-31 23:59:59.999999+00'],
    ];
    for (const [entryId, title, date, time] of extremes) {
      await db.query(`insert into public.entries(id,space_id,area,kind,title,entry_date,created_by,created_at)
        values ($1,$2,'trabalho','nota',$3,$4::date,$5,$6::timestamptz)`,
      [entryId, spaceId, title, date, userId, time]);
      const row = (await db.query('select to_json(t) as row from public.entries t where id=$1', [entryId])).rows[0].row;
      assert.equal(row.entry_date, date);
      data.entries.push(row);
      titles.push(title);
    }
    assert.equal(data.entries.at(-2).created_at, '4714-11-24T00:00:00+00:00 BC');
    assert.equal(data.entries.at(-1).created_at, '294276-12-31T23:59:59.999999+00:00');
    // O maior timestamp UTC muda de ano no fuso de apresentação.
    await db.query(`insert into public.entries(id,space_id,area,kind,title,created_by,created_at)
      values ($1,$2,'trabalho','nota','Limite',$3,'294276-12-31 23:59:59+00')`,
    [uuid(108), spaceId, userId]);
    await db.exec("set timezone='Pacific/Kiritimati'");
    const extreme = (await db.query('select to_json(t) as row from public.entries t where id=$1', [uuid(108)])).rows[0].row;
    assert.equal(extreme.created_at, '294277-01-01T13:59:59+14:00');
    data.entries.push(extreme);
    titles.push('Limite');
    const result = await run(fake(data).client);
    const exported = JSON.parse(result.json);
    assert.deepEqual(exported.entries.map((row) => row.title), titles);
    assert.deepEqual(exported.entries.map((row) => row.entry_date), data.entries.map((row) => row.entry_date));
    assert.deepEqual(exported.entries.map((row) => row.created_at), data.entries.map((row) => row.created_at));
    assert.equal(exported.finance_accounts[0].archived_at, 'infinity');
    assert.equal(exported.suppliers[0].name, '\u0085');
    assert.equal(exported.supplier_proposals[0].description, '\u0085');
    const rows = parseCsv(result.csv);
    const csvEntries = rows.filter((row) => row[1] === 'entry').map((row) => JSON.parse(row[6]));
    assert.deepEqual(csvEntries.map((row) => row.title), titles);
    assert.deepEqual(csvEntries.map((row) => row.entry_date), data.entries.map((row) => row.entry_date));
    assert.deepEqual(csvEntries.map((row) => row.created_at), data.entries.map((row) => row.created_at));
    for (const row of rows.slice(1)) for (const cell of row) assert.doesNotMatch(cell, /^[\t\r\n]|^\s*[=+\-@]/);
    assert.equal(exported.metadata.backup, false);
  } finally {
    await db.close();
  }
});

test('falha por tabela ou coluna ausente, privilégio negado e erro intermediário sem retornar arquivo', async () => {
  for (const table of Object.keys(fixture())) {
    for (const cursor of [null, fixture()[table][0].id]) {
      const { client, state } = fake();
      state.failTable = table;
      state.failPage = cursor;
      await assert.rejects(run(client), /Exportação não confirmada.*leitura/);
    }
    const { client, state } = fake();
    state.alterPage = (call, rows) => {
      if (call.table === table && rows.length) delete rows[0][table === 'entries' ? 'finance_account_id' : 'created_at'];
      return rows;
    };
    await assert.rejects(run(client), /coluna inválida/);
  }
  // Mesmo tabela vazia: erro de coluna reportado pela API não equivale a lista vazia.
  const { client, state } = fake({ ...fixture(), entries: [] });
  state.failTable = 'entries';
  await assert.rejects(run(client), /leitura/);
});

test('autenticação e associação inicial/final; revogação ou troca de token falham', async () => {
  for (const change of [
    (s) => { s.sessionUser = null; },
    (s) => { s.token = ''; },
    (s) => { s.sessionError = true; },
    (s) => { s.verifiedUser = uuid(3); },
    (s) => { s.userError = true; },
    (s) => { s.role = null; },
    (s) => { s.memberError = true; },
  ]) {
    const { client, state } = fake();
    change(state);
    await assert.rejects(run(client), /Exportação não confirmada/);
    assert.equal(state.calls.some((c) => c.table === 'entries'), false);
  }
  for (const change of [
    (s) => { s.role = null; },
    (s) => { s.role = 'viewer'; },
    (s) => { s.token = 'outro-token'; },
    (s) => { s.sessionUser = null; },
    (s) => { s.verifiedUser = null; },
  ]) {
    const { client, state } = fake();
    state.onCall = (call, s) => {
      if (call.table === 'supplier_proposals' && call.cursor === uuid(41)) change(s);
    };
    await assert.rejects(run(client), /Exportação não confirmada/);
  }
});

test('isCurrent com geração detecta A→B→A durante qualquer etapa assíncrona', async () => {
  for (const target of ['session', 'user', 'space_members', 'entries', 'finance_accounts', 'suppliers', 'supplier_proposals']) {
    const { client, state } = fake();
    let generation = 0;
    state.onCall = (call) => {
      if (call.kind === target || call.table === target) generation += 2; // espaço voltou a A
    };
    await assert.rejects(run(client, { isCurrent: () => generation === 0 }), /contexto alterado/);
  }
  await assert.rejects(run(fake().client, { isCurrent: () => false }), /contexto alterado/);
  await assert.rejects(run(fake().client, { isCurrent: () => { throw new Error('detalhe privado'); } }),
    /^Error: Exportação não confirmada: contexto alterado\.$/);
});

test('paginação funciona com 0, 500, 501 e mais de 1000 registros e página vazia final', async () => {
  for (const size of [0, 500, 501, 1001]) {
    const data = { entries: [], finance_accounts: [], suppliers: [], supplier_proposals: [] };
    for (let n = 0; n < size; n++) data.entries.push({
      ...common(n + 100), area: 'trabalho', kind: 'tarefa', title: 'Tarefa',
      category: '', details: '', entry_date: null, amount_cents: null, done: false, finance_account_id: null,
    });
    const { client, state } = fake(data);
    state.pageSize = 500;
    const result = JSON.parse((await run(client)).json);
    assert.equal(result.entries.length, size);
    assert.equal(state.calls.filter((call) => call.table === 'entries').length, Math.ceil(size / 500) + 1);
  }
});

test('valida IDs, espaço, cursor, vínculos e limite sem truncamento', async () => {
  for (const mutate of [
    (r) => { r.entries[0].id = 'id-inválido'; },
    (r) => { r.entries[0].created_by = ''; },
    (r) => { r.entries[0].finance_account_id = uuid(99); },
    (r) => { r.supplier_proposals[0].supplier_id = uuid(99); },
    (r) => { r.supplier_proposals[0].area = 'apartamento'; },
    (r) => { r.entries[0].finance_account_id = undefined; },
  ]) {
    const data = fixture();
    mutate(data);
    await assert.rejects(run(fake(data).client), /Exportação não confirmada/);
  }
  const otherSpace = fake();
  otherSpace.state.alterPage = (call, rows) => {
    if (call.table === 'entries' && rows.length) rows[0].space_id = uuid(99);
    return rows;
  };
  await assert.rejects(run(otherSpace.client), /registro ou coluna inválida/);
  const repeat = fake();
  repeat.state.alterPage = (call, rows) => {
    if (call.table === 'entries' && call.cursor) return [repeat.state.data.entries[0]];
    return rows;
  };
  await assert.rejects(run(repeat.client), /cursor sem progresso/);
  await assert.rejects(run(fake().client, { maxRows: 1 }), /limite/);
  assert.ok((await run(fake().client, { maxRows: 2 })).json);
  await assert.rejects(run(fake().client, { maxRows: 10001 }), /parâmetros/);
});

test('valida forma legada, datas H17, zero/nulo e inteiros seguros sem arredondamento', async () => {
  for (const mutate of [
    (r) => { r.entries[0].entry_date = '2026-13-01'; },
    (r) => { r.entries[0].entry_date = '2026-02-00'; },
    (r) => { r.entries[0].entry_date = 123; },
    (r) => { r.entries[0].title = ' '.repeat(200); },
    (r) => { r.entries[0].title = ' '.repeat(130) + 'X'.repeat(121); },
    (r) => { r.entries[0].created_at = '2026-02-28T25:00:00Z'; },
    (r) => { r.entries[0].created_at = '2026-02-28T12:00:00'; },
    (r) => { r.finance_accounts[0].archived_at = 'amanhã'; },
    (r) => { r.supplier_proposals[0].valid_until = '2026-02-30'; },
    (r) => { r.supplier_proposals[0].valid_until = '2023-02-29'; },
    (r) => { r.supplier_proposals[0].valid_until = 'infinity'; },
    (r) => { r.supplier_proposals[0].valid_until = '4714-11-24 BC'; },
    (r) => { r.supplier_proposals[0].amount_cents = '01'; },
    (r) => { r.supplier_proposals[0].amount_cents = -1; },
    (r) => { r.supplier_proposals[0].amount_cents = 1.1; },
    (r) => { r.supplier_proposals[0].amount_cents = Number.MAX_SAFE_INTEGER + 1; },
    (r) => { r.supplier_proposals[0].amount_cents = '9000000000001'; },
    (r) => { r.entries[0].amount_cents = 0; },
    (r) => { r.entries[1].amount_cents = 1; },
    (r) => { r.entries[0].details = 'x'.repeat(4001); },
    (r) => { r.supplier_proposals[0].description = 'x'.repeat(4001); },
  ]) {
    const data = fixture();
    mutate(data);
    await assert.rejects(run(fake(data).client), /Exportação não confirmada/);
  }
  const data = fixture();
  data.supplier_proposals[0].amount_cents = '9000000000000';
  data.supplier_proposals[0].valid_until = '2000-02-29';
  assert.equal(JSON.parse((await run(fake(data).client)).json).supplier_proposals[0].amount_cents, '9000000000000');
});

test('datas legadas de forma válida não são revalidadas como calendário pela exportação', async () => {
  // A procedência é uma coluna PostgreSQL tipada; uma API fictícia adulterada
  // pode entregar datas impossíveis com forma válida e não será detectada aqui.
  const data = fixture();
  data.entries[0].entry_date = '2023-02-29';
  data.entries[0].created_at = '2026-02-29T12:00:00Z';
  const entry = JSON.parse((await run(fake(data).client)).json).entries[0];
  assert.equal(entry.entry_date, '2023-02-29');
  assert.equal(entry.created_at, '2026-02-29T12:00:00Z');
});
