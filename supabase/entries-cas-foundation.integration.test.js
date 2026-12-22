import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { exportSpace } from '../src/spaceExport.js';

const migration = await readFile(new URL('./migrations/20261222100000_entries_cas_foundation.sql', import.meta.url), 'utf8');
const schema = (await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
  .replace('create extension if not exists pgcrypto;', '');
const h11 = await readFile(new URL('./migrations/20261222090000_finance_accounts.sql', import.meta.url), 'utf8');
const ids = Array.from({ length: 10 }, (_, n) => `00000000-0000-0000-0000-${String(n + 1).padStart(12, '0')}`);
const [owner, editor, viewer, outsider, space, entry, other, account, secondSpace] = ids;

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `);
  await db.exec(schema);
  await db.exec(h11);
  for (const id of [owner, editor, viewer, outsider]) await db.query('insert into auth.users(id) values ($1)', [id]);
  await db.query("insert into public.spaces(id,name,owner_id) values ($1,'A',$3),($2,'B',$3)", [space, secondSpace, owner]);
  await db.query(`insert into public.space_members(space_id,user_id,role)
    values ($1,$3,'owner'),($1,$4,'editor'),($1,$5,'viewer'),($2,$3,'owner')`,
  [space, secondSpace, owner, editor, viewer]);
  await db.query(`insert into public.entries(id,space_id,area,kind,title,created_by)
    values ($1,$3,'casamento','tarefa','Existente',$4),($2,$3,'apartamento','nota','Outra',$4)`,
  [entry, other, space, owner]);
  return db;
}

const tokens = async (db, id) => (await db.query(
  'select revision::text, incarnation::text from public.entries where id=$1', [id])).rows[0];
const assume = (db, id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);

test('migração rejeita incompatibilidades sem alterações parciais nem substituições', async (t) => {
  const scenarios = [
    ['trigger anterior', `create function public.extra() returns trigger language plpgsql as $$begin return new; end$$;
      create trigger aaa before update on public.entries for each row execute function public.extra();`],
    ['trigger posterior', `create function public.extra() returns trigger language plpgsql as $$begin return new; end$$;
      create trigger zzz before insert on public.entries for each row execute function public.extra();`],
    ['trigger após linha', `create function public.extra() returns trigger language plpgsql as $$begin return new; end$$;
      create trigger zzz after update on public.entries for each row execute function public.extra();`],
    ['trigger de comando', `create function public.extra() returns trigger language plpgsql as $$begin return null; end$$;
      create trigger extra after update on public.entries for each statement execute function public.extra();`],
    ['H11 desativada', 'alter table public.entries disable trigger entries_guard_finance_account'],
    ['H11 replica', 'alter table public.entries enable replica trigger entries_guard_finance_account'],
    ['H11 ausente', 'drop trigger entries_guard_finance_account on public.entries'],
    ['H11 limitada por coluna', `drop trigger entries_guard_finance_account on public.entries;
      create trigger entries_guard_finance_account before insert or update of finance_account_id on public.entries
      for each row execute function public.guard_entry_finance_account()`],
    ['função H11 alterada', `create or replace function public.guard_entry_finance_account() returns trigger
      language plpgsql set search_path = '' as $$begin return new; end$$`],
    ['função H11 definer', 'alter function public.guard_entry_finance_account() security definer'],
    ['regra adicional', 'create rule entries_noop as on update to public.entries do also nothing'],
    ['coluna existente', 'alter table public.entries add column revision bigint default 42'],
    ['função existente', `create function public.entries_h22_cas_tokens() returns trigger
      language plpgsql as $$begin return null; end$$`],
  ];
  for (const [label, prepare] of scenarios) {
    await t.test(label, async () => {
      const db = await setup();
      try {
        await db.exec(prepare);
        await assert.rejects(db.exec(migration));
        await db.exec('rollback');
        const columns = (await db.query(`select column_name from information_schema.columns
          where table_schema='public' and table_name='entries' and column_name in ('revision','incarnation')
          order by column_name`)).rows.map((r) => r.column_name);
        assert.deepEqual(columns, label === 'coluna existente' ? ['revision'] : []);
        assert.equal((await db.query("select count(*)::int as n from public.entries")).rows[0].n, 2);
        if (label === 'função existente') {
          assert.match((await db.query("select prosrc from pg_proc where oid='public.entries_h22_cas_tokens()'::regprocedure")).rows[0].prosrc, /return null/);
        }
      } finally {
        await db.close();
      }
    });
  }
});

test('tokens locais: dados existentes, forja, ABA, CAS sequencial e permissões', async () => {
  const db = await setup();
  const q = (sql, params = []) => db.query(sql, params);
  try {
    const before = (await q('select * from public.entries order by id')).rows;
    const securityBefore = (await q(`select relacl::text, relrowsecurity, relforcerowsecurity
      from pg_class where oid='public.entries'::regclass`)).rows;
    const policiesBefore = (await q("select * from pg_policies where schemaname='public' and tablename='entries' order by policyname")).rows;
    await db.exec(migration);
    assert.deepEqual((await q(`select relacl::text, relrowsecurity, relforcerowsecurity
      from pg_class where oid='public.entries'::regclass`)).rows, securityBefore);
    assert.deepEqual((await q("select * from pg_policies where schemaname='public' and tablename='entries' order by policyname")).rows, policiesBefore);
    const after = (await q('select * from public.entries order by id')).rows;
    for (let i = 0; i < before.length; i++) {
      const { revision, incarnation, ...original } = after[i];
      assert.deepEqual(original, before[i]);
      assert.equal(String(revision), '0');
      assert.match(incarnation, /^[0-9a-f-]{36}$/);
    }
    assert.notEqual(after[0].incarnation, after[1].incarnation);

    await db.exec('set role authenticated');
    await assume(db, owner);
    const forged = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    await q(`insert into public.entries(id,space_id,area,kind,title,created_by,revision,incarnation)
      values ($1,$2,'casamento','tarefa','Nova',$3,99,$4)`, [ids[9], space, owner, forged]);
    const initial = await tokens(db, ids[9]);
    assert.equal(initial.revision, '0');
    assert.notEqual(initial.incarnation, forged);
    await q('update public.entries set title=$1,revision=999,incarnation=$2 where id=$3', ['B', forged, ids[9]]);
    assert.deepEqual(await tokens(db, ids[9]), { revision: '1', incarnation: initial.incarnation });
    await q('update public.entries set title=title,revision=null,incarnation=null where id=$1', [ids[9]]);
    assert.deepEqual(await tokens(db, ids[9]), { revision: '2', incarnation: initial.incarnation });
    await q("update public.entries set title='Nova' where id=$1", [ids[9]]);
    assert.deepEqual(await tokens(db, ids[9]), { revision: '3', incarnation: initial.incarnation });

    // Duas leituras da mesma versão; somente a primeira comparação ainda corresponde.
    const readA = await tokens(db, ids[9]);
    const readB = await tokens(db, ids[9]);
    const cas = (token, title) => q(`update public.entries set title=$1
      where id=$2 and revision=$3::bigint and incarnation=$4::uuid returning id`,
    [title, ids[9], token.revision, token.incarnation]);
    assert.equal((await cas({ ...readA, revision: null }, 'Sem revisão')).rows.length, 0);
    assert.equal((await cas({ ...readA, incarnation: null }, 'Sem encarnação')).rows.length, 0);
    assert.equal((await cas(readA, 'Editada')).rows.length, 1);
    assert.equal((await cas(readB, 'Obsoleta')).rows.length, 0);
    assert.equal((await cas(initial, 'ABA')).rows.length, 0);
    const beforeDelete = await tokens(db, ids[9]);
    await q('delete from public.entries where id=$1', [ids[9]]);
    await q(`insert into public.entries(id,space_id,area,kind,title,created_by,revision,incarnation)
      values ($1,$2,'casamento','tarefa','Recriada',$3,null,null)`, [ids[9], space, owner]);
    const recreated = await tokens(db, ids[9]);
    assert.equal(recreated.revision, '0');
    assert.notEqual(recreated.incarnation, beforeDelete.incarnation);
    assert.equal((await cas(beforeDelete, 'Antiga')).rows.length, 0);
    assert.equal((await cas(initial, 'Primeira encarnação')).rows.length, 0);

    await assume(db, editor);
    assert.equal((await q("update public.entries set title='Editor' where id=$1 returning id", [entry])).rows.length, 1);
    await assume(db, viewer);
    assert.ok(await tokens(db, entry));
    assert.equal((await q("update public.entries set title='Negada' where id=$1 returning id", [entry])).rows.length, 0);
    await assert.rejects(q(`insert into public.entries(space_id,area,kind,title,created_by)
      values ($1,'casamento','tarefa','Negada',$2)`, [space, viewer]));
    await assume(db, outsider);
    assert.equal(await tokens(db, entry), undefined);
    assert.equal((await q('delete from public.entries where id=$1 returning id', [entry])).rows.length, 0);
    await db.exec('reset role; set role anon');
    await assert.rejects(q('select * from public.entries'), /permission denied/);
  } finally {
    await db.close();
  }
});

test('H11 continua validando vínculos e overflow reverte toda a transação', async () => {
  const db = await setup();
  const q = (sql, params = []) => db.query(sql, params);
  try {
    await db.exec(migration);
    await q(`insert into public.finance_accounts(id,space_id,name,type,created_by)
      values ($1,$2,'Conta','dinheiro',$3)`, [account, space, owner]);
    await assert.rejects(q(`insert into public.entries(space_id,area,kind,title,entry_date,amount_cents,created_by,finance_account_id)
      values ($1,'financas','despesa','Inválida','2026-01-01',100,$2,$3)`, [secondSpace, owner, account]));
    await q(`insert into public.entries(id,space_id,area,kind,title,entry_date,amount_cents,created_by,finance_account_id)
      values ($1,$2,'financas','despesa','Válida','2026-01-01',100,$3,$4)`, [ids[9], space, owner, account]);
    await q('update public.finance_accounts set archived_at=now() where id=$1', [account]);
    await assert.rejects(q(`insert into public.entries(space_id,area,kind,title,entry_date,amount_cents,created_by,finance_account_id)
      values ($1,'financas','despesa','Arquivada','2026-01-01',100,$2,$3)`, [space, owner, account]));
    await q("update public.entries set title='Histórico' where id=$1", [ids[9]]);
    assert.equal((await tokens(db, ids[9])).revision, '1');

    // Só neste banco isolado: construir estado-limite impossível de atingir no teste.
    await db.exec('alter table public.entries disable trigger entries_h22_cas_tokens');
    await q('update public.entries set revision=9007199254740990 where id=$1', [other]);
    await db.exec('alter table public.entries enable trigger entries_h22_cas_tokens');
    await q('update public.entries set title=title where id=$1', [other]);
    assert.equal((await tokens(db, other)).revision, '9007199254740991');
    const beforeEntry = (await q('select * from public.entries where id=$1', [entry])).rows[0];
    const beforeOther = (await q('select * from public.entries where id=$1', [other])).rows[0];
    await db.exec('begin');
    await q("update public.entries set title='Reverter' where id=$1", [entry]);
    await assert.rejects(q("update public.entries set title='Overflow' where id=$1", [other]),
      (error) => error.code === '22003' && /overflow da revisão/.test(error.message));
    await db.exec('rollback');
    assert.deepEqual((await q('select * from public.entries where id=$1', [entry])).rows[0], beforeEntry);
    assert.deepEqual((await q('select * from public.entries where id=$1', [other])).rows[0], beforeOther);
  } finally {
    await db.close();
  }
});

test('limite seguro mantém tokens JSON exatos e bloqueia CAS obsoleto e overflow', async () => {
  const db = await setup();
  const q = (sql, params = []) => db.query(sql, params);
  try {
    await db.exec(migration);
    // Apenas no banco descartável, constrói a vizinhança da fronteira.
    await db.exec('alter table public.entries disable trigger entries_h22_cas_tokens');
    await assert.rejects(q('update public.entries set revision=9007199254740992 where id=$1', [entry]),
      (error) => error.code === '23514');
    await assert.rejects(q('update public.entries set revision=-1 where id=$1', [entry]),
      (error) => error.code === '23514');
    await q('update public.entries set revision=9007199254740989 where id=$1', [entry]);
    await db.exec('alter table public.entries enable trigger entries_h22_cas_tokens');
    const snapshot = async () => (await q('select row_to_json(e) as value from public.entries e where id=$1', [entry])).rows[0].value;
    const cas = (token, title) => q(`update public.entries set title=$1
      where id=$2 and revision=$3::bigint and incarnation=$4::uuid returning revision::text`,
    [title, entry, String(token.revision), token.incarnation]);
    const before = await snapshot();
    assert.equal(before.revision, Number.MAX_SAFE_INTEGER - 2);
    assert.equal(JSON.parse(JSON.stringify(before)).revision, Number.MAX_SAFE_INTEGER - 2);
    assert.equal((await cas(before, 'Primeiro')).rows[0].revision, '9007199254740990');
    assert.equal((await cas(before, 'Obsoleto')).rows.length, 0);
    const penultimate = await snapshot();
    assert.equal(penultimate.revision, Number.MAX_SAFE_INTEGER - 1);
    assert.equal(JSON.parse(JSON.stringify(penultimate)).revision, Number.MAX_SAFE_INTEGER - 1);
    assert.equal((await cas(penultimate, 'Último')).rows[0].revision, '9007199254740991');
    const last = await snapshot();
    assert.equal(last.revision, Number.MAX_SAFE_INTEGER);
    assert.equal(JSON.parse(JSON.stringify(last)).revision, Number.MAX_SAFE_INTEGER);
    assert.equal((await cas(penultimate, 'Obsoleto')).rows.length, 0);
    await assert.rejects(cas(last, 'Overflow'),
      (error) => error.code === '22003' && /overflow da revisão/.test(error.message));
    assert.deepEqual(await snapshot(), last);
  } finally {
    await db.close();
  }
});

test('exportação existente usa projeção explícita sem incluir os tokens', async () => {
  const db = await setup();
  try {
    await db.exec(migration);
    const raw = JSON.parse(JSON.stringify((await db.query('select * from public.entries where id=$1', [entry])).rows[0]));
    const selected = [];
    const client = {
      auth: {
        getSession: async () => ({ data: { session: { user: { id: owner }, access_token: 'ficticio' } } }),
        getUser: async () => ({ data: { user: { id: owner } } }),
      },
      from(table) {
        let columns = '';
        let cursor = null;
        const query = {
          select(value) { columns = value; selected.push([table, value]); return query; },
          eq() { return query; },
          order() { return query; },
          limit() { return query; },
          gt(_column, value) { cursor = value; return query; },
          async maybeSingle() { return { data: { role: 'owner' } }; },
          then(resolve) {
            const rows = table === 'entries' && cursor === null
              ? [Object.fromEntries(columns.split(',').map((column) => [column, raw[column]]))] : [];
            return Promise.resolve({ data: rows }).then(resolve);
          },
        };
        return query;
      },
    };
    const output = JSON.parse((await exportSpace(client, {
      spaceId: space, userId: owner, isCurrent: () => true,
    })).json);
    assert.equal(output.entries.length, 1);
    assert.equal(output.entries[0].id, entry);
    assert.equal(Object.hasOwn(output.entries[0], 'revision'), false);
    assert.equal(Object.hasOwn(output.entries[0], 'incarnation'), false);
    assert.ok(selected.some(([table, columns]) => table === 'entries' && !columns.includes('revision')));
  } finally {
    await db.close();
  }
});
