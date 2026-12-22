import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('migração falha integralmente se papéis herdarem privilégios das novas tabelas', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role inherited_access;
      grant inherited_access to authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    `);
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
    await db.exec(schema.replace('create extension if not exists pgcrypto;', ''));
    await db.exec('alter default privileges grant select on tables to inherited_access');
    const migration = await readFile(new URL('./migrations/20261222093000_suppliers.sql', import.meta.url), 'utf8');
    await assert.rejects(db.exec(migration), /Privilégio herdado/);
    await db.exec('rollback');
    const result = await db.query("select to_regclass('public.suppliers') as suppliers, to_regclass('public.supplier_proposals') as proposals");
    assert.deepEqual(result.rows, [{ suppliers: null, proposals: null }]);
  } finally {
    await db.close();
  }
});

test('H17 isolada: grants, RLS, integridade e ciclo de vida', async () => {
  const db = new PGlite();
  const [owner, editor, viewer, outsider] = [1, 2, 3, 4].map((n) => `00000000-0000-0000-0000-00000000000${n}`);
  const [a, b] = [1, 2].map((n) => `10000000-0000-0000-0000-00000000000${n}`);
  const [supplier, other, apartment] = [1, 2, 3].map((n) => `20000000-0000-0000-0000-00000000000${n}`);
  const [p1, p2, p3] = [1, 2, 3].map((n) => `30000000-0000-0000-0000-00000000000${n}`);
  const q = (sql, params = []) => db.query(sql, params);
  const assume = (id) => q("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  const count = async (table) => (await q(`select count(*)::int as n from public.${table}`)).rows[0].n;
  const insertSupplier = (id, space, area, name, author) => q(
    'insert into public.suppliers(id,space_id,area,name,created_by) values ($1,$2,$3,$4,$5)',
    [id, space, area, name, author]);
  const insertProposal = (id, space, area, target, description, amount, date, author) => q(
    'insert into public.supplier_proposals(id,space_id,area,supplier_id,description,amount_cents,valid_until,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8)',
    [id, space, area, target, description, amount, date, author]);
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;
    `);
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
    await db.exec(schema.replace('create extension if not exists pgcrypto;', ''));
    for (const id of [owner, editor, viewer, outsider]) await q('insert into auth.users(id) values ($1)', [id]);
    await q("insert into public.spaces(id,name,owner_id) values ($1,'A',$3),($2,'B',$3)", [a, b, owner]);
    await q(`insert into public.space_members(space_id,user_id,role)
      values ($1,$3,'owner'),($1,$4,'editor'),($1,$5,'viewer'),($2,$3,'owner')`, [a, b, owner, editor, viewer]);
    await q(`insert into public.entries(space_id,area,kind,title,created_by)
      values ($1,'casamento','nota','Existente',$2)`, [a, owner]);
    const originalEntries = (await q('select * from public.entries')).rows;

    // Simula privilégios padrão amplos herdados de PUBLIC e concedidos aos papéis.
    await db.exec('alter default privileges grant all on tables to public, anon, authenticated');
    await db.exec(await readFile(new URL('./migrations/20261222093000_suppliers.sql', import.meta.url), 'utf8'));
    for (const table of ['suppliers', 'supplier_proposals']) {
      for (const role of ['anon', 'authenticated']) {
        for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
          assert.equal((await q('select has_table_privilege($1,$2,$3) as allowed',
            [role, `public.${table}`, privilege])).rows[0].allowed, false, `${role}/${table}/${privilege}`);
        }
      }
    }
    for (const role of ['anon', 'authenticated']) {
      for (const fn of ['guard_supplier_identity()', 'guard_supplier_proposal_identity()']) {
        assert.equal((await q('select has_function_privilege($1,$2,$3) as allowed',
          [role, `public.${fn}`, 'EXECUTE'])).rows[0].allowed, false);
      }
      await db.exec(`set role ${role}`);
      await assert.rejects(q('select * from public.suppliers'), /permission denied/);
      await assert.rejects(q('select * from public.supplier_proposals'), /permission denied/);
      await db.exec('reset role');
    }
    // Ativação exclusivamente neste banco em memória; não é uma migração de grants.
    await db.exec('grant select,insert,update,delete on public.suppliers,public.supplier_proposals to authenticated');
    await db.exec('set role authenticated');
    await assume(owner);
    await insertSupplier(supplier, a, 'casamento', 'Fornecedor', owner);
    await insertSupplier(other, b, 'casamento', 'Fornecedor', owner);
    await insertSupplier(apartment, a, 'apartamento', 'Outro', owner);
    await assert.rejects(insertProposal(p1, b, 'casamento', supplier, 'Cruzado', null, null, owner), /foreign key/);
    await assert.rejects(insertProposal(p1, a, 'casamento', apartment, 'Cruzado', null, null, owner), /foreign key/);
    await assert.rejects(insertSupplier(p1, a, 'casamento', 'Falso', editor));
    for (const name of ['', ' ', '\u00a0Nome', 'Nome\ufeff', 'x'.repeat(121)]) {
      await assert.rejects(insertSupplier(p1, a, 'casamento', name, owner));
    }
    await insertSupplier(p1, a, 'casamento', '😀'.repeat(120), owner);
    await q('delete from public.suppliers where id=$1', [p1]);
    await assert.rejects(insertSupplier(p1, a, 'financas', 'X', owner));

    await assume(editor);
    await insertProposal(p1, a, 'casamento', supplier, 'Sem valor', null, null, editor);
    await insertProposal(p2, a, 'casamento', supplier, 'Zero', '0', '2026-12-22', editor);
    await insertProposal(p3, a, 'casamento', supplier, 'Máximo', '9000000000000', '2026-12-23', editor);
    const stored = await q('select id,amount_cents::text as amount,valid_until::text from public.supplier_proposals order by id');
    assert.deepEqual(stored.rows.map((r) => r.amount), [null, '0', '9000000000000']);
    assert.deepEqual(stored.rows.map((r) => r.valid_until), [null, '2026-12-22', '2026-12-23']);
    for (const [space, area, target] of [[a, 'casamento', other], [a, 'casamento', apartment], [b, 'casamento', supplier]]) {
      await assert.rejects(insertProposal('40000000-0000-0000-0000-000000000001', space, area, target, 'Inválido', null, null, editor));
    }
    for (const [description, amount, date, author] of [
      ['', null, null, editor], ['\u00a0', null, null, editor], ['x'.repeat(4001), null, null, editor],
      ['X', '-1', null, editor], ['X', '9000000000001', null, editor],
      ['X', null, '2026-02-29', editor], ['X', null, 'infinity', editor],
      ['X', null, '10000-01-01', editor], ['X', null, null, owner],
    ]) await assert.rejects(insertProposal('40000000-0000-0000-0000-000000000001', a, 'casamento', supplier, description, amount, date, author));
    await q("update public.suppliers set name='Renomeado' where id=$1", [supplier]);
    await q("update public.supplier_proposals set description='Atualizada',amount_cents=0 where id=$1", [p1]);
    for (const [table, id, updates] of [
      ['suppliers', supplier, [`id='40000000-0000-0000-0000-000000000001'`, `space_id='${b}'`, "area='apartamento'", `created_by='${editor}'`, "created_at='2000-01-01'"]],
      ['supplier_proposals', p1, [`id='40000000-0000-0000-0000-000000000001'`, `space_id='${b}'`, "area='apartamento'", `supplier_id='${apartment}'`, `created_by='${owner}'`, "created_at='2000-01-01'"]],
    ]) {
      for (const update of updates) await assert.rejects(q(`update public.${table} set ${update} where id=$1`, [id]), /Identidade imutável/);
    }
    await assert.rejects(q('delete from public.suppliers where id=$1', [supplier]), /foreign key/);
    assert.equal(await count('supplier_proposals'), 3);
    await q('delete from public.supplier_proposals where id=$1', [p2]);
    assert.equal(await count('supplier_proposals'), 2);

    await assume(viewer);
    assert.equal(await count('suppliers'), 2);
    assert.equal(await count('supplier_proposals'), 2);
    await assert.rejects(insertSupplier(p2, a, 'casamento', 'Não', viewer));
    await assert.rejects(insertProposal(p2, a, 'casamento', supplier, 'Não', null, null, viewer));
    for (const table of ['suppliers', 'supplier_proposals']) {
      assert.equal((await q(`delete from public.${table} returning id`)).rows.length, 0);
      const field = table === 'suppliers' ? 'name' : 'description';
      assert.equal((await q(`update public.${table} set ${field}='Não' returning id`)).rows.length, 0);
    }
    await assume(outsider);
    assert.equal(await count('suppliers'), 0);
    assert.equal(await count('supplier_proposals'), 0);
    await assert.rejects(insertSupplier(p2, a, 'casamento', 'Não', outsider));
    await assert.rejects(insertProposal(p2, a, 'casamento', supplier, 'Não', null, null, outsider));
    await db.exec('reset role');
    await db.exec('set role anon');
    await assert.rejects(q('select * from public.suppliers'), /permission denied/);
    await assert.rejects(q('select * from public.supplier_proposals'), /permission denied/);
    await db.exec('reset role');
    await q('delete from public.space_members where space_id=$1 and user_id=$2', [a, editor]);
    await db.exec('set role authenticated');
    await assume(editor);
    assert.equal(await count('suppliers'), 0);
    assert.equal(await count('supplier_proposals'), 0);
    await assert.rejects(insertProposal(p2, a, 'casamento', supplier, 'Não', null, null, editor));
    await db.exec('reset role');

    // Revogar bloqueia novas leituras sem destruir registros.
    await db.exec('revoke all on public.suppliers, public.supplier_proposals from authenticated');
    await db.exec('set role authenticated');
    await assert.rejects(q('select * from public.suppliers'), /permission denied/);
    await db.exec('reset role');
    assert.equal(await count('suppliers'), 3);
    assert.equal(await count('supplier_proposals'), 2);
    assert.deepEqual((await q('select * from public.entries')).rows, originalEntries);
    // NO ACTION é verificada ao fim do statement: ambas as cascatas do espaço terminam juntas.
    await q('delete from public.spaces where id=$1', [a]);
    assert.equal(await count('suppliers'), 1);
    assert.equal(await count('supplier_proposals'), 0);
    assert.equal(await count('entries'), 0);
    assert.equal((await q('select count(*)::int as n from public.spaces where id=$1', [b])).rows[0].n, 1);
  } finally {
    await db.close();
  }
});
