import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('migração de contas preserva isolamento e bloqueia vínculos inválidos', async () => {
  const db = new PGlite();
  const owner = '00000000-0000-0000-0000-000000000001';
  const editor = '00000000-0000-0000-0000-000000000002';
  const viewer = '00000000-0000-0000-0000-000000000003';
  const outsider = '00000000-0000-0000-0000-000000000004';
  const spaceA = '10000000-0000-0000-0000-000000000001';
  const spaceB = '10000000-0000-0000-0000-000000000002';
  const account = '20000000-0000-0000-0000-000000000001';
  const entry = '30000000-0000-0000-0000-000000000001';
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;
    `);
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
    // PGlite fornece gen_random_uuid no núcleo, mas não inclui a extensão pgcrypto.
    await db.exec(schema.replace('create extension if not exists pgcrypto;', ''));
    await db.exec(await readFile(new URL('./migrations/20261222090000_finance_accounts.sql', import.meta.url), 'utf8'));
    for (const id of [owner, editor, viewer, outsider]) {
      await db.query('insert into auth.users(id, email, email_confirmed_at) values ($1, $2, now())', [id, `${id}@example.invalid`]);
    }
    await db.query('insert into public.spaces(id, name, owner_id) values ($1, $2, $3), ($4, $5, $3)', [spaceA, 'A', owner, spaceB, 'B']);
    await db.query(`insert into public.space_members(space_id, user_id, role)
      values ($1,$2,'owner'),($1,$3,'editor'),($1,$4,'viewer'),($5,$2,'owner')`, [spaceA, owner, editor, viewer, spaceB]);
    await db.exec('set role authenticated');
    const assume = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);

    await assume(owner);
    await db.query(`insert into public.finance_accounts(id, space_id, name, type, created_by)
      values ($1,$2,'Conta','dinheiro',$3)`, [account, spaceA, owner]);
    await assert.rejects(db.query(`insert into public.finance_accounts(space_id,name,type,created_by)
      values ($1,$2,'dinheiro',$3)`, [spaceA, '\tConta\t', owner]));
    await assert.rejects(db.query(`insert into public.finance_accounts(space_id,name,type,institution,created_by)
      values ($1,'Conta','dinheiro',$2,$3)`, [spaceA, '\nBanco\n', owner]));
    for (const whitespace of ['\u00a0', '\ufeff']) {
      await assert.rejects(db.query(`insert into public.finance_accounts(space_id,name,type,created_by)
        values ($1,$2,'dinheiro',$3)`, [spaceA, `${whitespace}Conta${whitespace}`, owner]));
      await assert.rejects(db.query(`insert into public.finance_accounts(space_id,name,type,institution,created_by)
        values ($1,'Conta','dinheiro',$2,$3)`, [spaceA, `${whitespace}Banco${whitespace}`, owner]));
    }
    await db.query(`insert into public.entries(id,space_id,area,kind,title,entry_date,amount_cents,created_by,finance_account_id)
      values ($1,$2,'financas','despesa','Teste','2026-01-01',100,$3,$4)`, [entry, spaceA, owner, account]);
    await assert.rejects(db.query(`insert into public.entries(space_id,area,kind,title,entry_date,amount_cents,created_by,finance_account_id)
      values ($1,'financas','despesa','Inválida','2026-01-01',100,$2,$3)`, [spaceB, owner, account]));

    await assume(viewer);
    assert.equal((await db.query('select count(*)::int as n from public.finance_accounts where space_id=$1', [spaceA])).rows[0].n, 1);
    await assert.rejects(db.query(`insert into public.finance_accounts(space_id,name,type,created_by)
      values ($1,'Negada','dinheiro',$2)`, [spaceA, viewer]));
    assert.equal((await db.query("update public.finance_accounts set name='Negada' where id=$1 returning id", [account])).rows.length, 0);

    await assume(outsider);
    assert.equal((await db.query('select count(*)::int as n from public.finance_accounts')).rows[0].n, 0);
    await assert.rejects(db.query(`insert into public.finance_accounts(space_id,name,type,created_by)
      values ($1,'Negada','dinheiro',$2)`, [spaceA, outsider]));

    await assume(editor);
    await db.query('update public.finance_accounts set archived_at=now() where id=$1', [account]);
    await assert.rejects(db.query(`insert into public.entries(space_id,area,kind,title,entry_date,amount_cents,created_by,finance_account_id)
      values ($1,'financas','despesa','Nova','2026-01-02',100,$2,$3)`, [spaceA, editor, account]));
    assert.equal((await db.query("update public.entries set title='Histórico' where id=$1 returning id", [entry])).rows.length, 1);
    await assert.rejects(db.query("update public.finance_accounts set name='Alteração' where id=$1", [account]));

    await db.exec('reset role');
    await db.query('delete from public.space_members where space_id=$1 and user_id=$2', [spaceA, editor]);
    await db.exec('set role authenticated');
    await assume(editor);
    assert.equal((await db.query('select count(*)::int as n from public.finance_accounts where space_id=$1', [spaceA])).rows[0].n, 0);
  } finally {
    await db.close();
  }
});
