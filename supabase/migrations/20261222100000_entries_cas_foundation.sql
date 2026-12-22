-- H22: experimento local; não aplicar sem autorização e validação independente.
-- Requer schema.sql e H11; a checagem abaixo cobre apenas o trigger de entries,
-- não valida integralmente H11 nem o schema. A garantia depende de triggers não serem
-- desativados ou modificados (incluindo suas funções). Não protege escritas sem
-- CAS nem identifica replay. UUIDs aleatórios têm risco residual de colisão.
begin;

-- Impede mudanças concorrentes de DDL entre a inspeção e a criação do trigger.
lock table public.entries in access exclusive mode;

do $check$
declare
  expected_h11 text := $h11$
declare account_archived_at timestamptz;
begin
  if new.finance_account_id is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.finance_account_id is not distinct from old.finance_account_id
      and new.space_id is not distinct from old.space_id then
      return new;
    end if;
  end if;
  select archived_at into account_archived_at from public.finance_accounts
    where space_id = new.space_id and id = new.finance_account_id for share;
  if not found or account_archived_at is not null then
    raise exception 'Conta inexistente, inacessível ou arquivada.';
  end if;
  return new;
end
$h11$;
begin
  if not exists (
    select 1 from pg_catalog.pg_class c
    where c.oid = 'public.entries'::regclass and c.relkind = 'r'
  ) or exists (
    select 1 from pg_catalog.pg_inherits
    where inhrelid = 'public.entries'::regclass or inhparent = 'public.entries'::regclass
  ) then
    raise exception 'H22: entries deve ser tabela comum sem herança ou partições.';
  end if;
  if exists (select 1 from pg_catalog.pg_rewrite where ev_class = 'public.entries'::regclass) then
    raise exception 'H22: regras em entries são incompatíveis; revisão necessária.';
  end if;
  -- Qualquer trigger de usuário adicional pode alterar NEW, suprimir linhas ou
  -- efetuar escritas indiretas. Não supor que uma ordenação por nome seja segura.
  if (select count(*) from pg_catalog.pg_trigger
      where tgrelid = 'public.entries'::regclass and not tgisinternal) <> 1
    or not exists (
      select 1 from pg_catalog.pg_trigger t
      join pg_catalog.pg_proc p on p.oid = t.tgfoid
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      join pg_catalog.pg_language l on l.oid = p.prolang
      where t.tgrelid = 'public.entries'::regclass and not t.tgisinternal
        and t.tgname = 'entries_guard_finance_account'
        and t.tgtype = 23 and t.tgenabled = 'O'
        and t.tgnargs = 0 and t.tgqual is null and t.tgattr = ''::int2vector
        and n.nspname = 'public' and p.proname = 'guard_entry_finance_account'
        and p.pronargs = 0 and p.prorettype = 'pg_catalog.trigger'::regtype
        and l.lanname = 'plpgsql' and not p.prosecdef
        and p.proconfig = array['search_path=""']::text[]
        and p.prosrc = expected_h11
    ) then
    raise exception 'H22: trigger H11 ausente, alterado ou acompanhado de trigger incompatível.';
  end if;
end
$check$;

-- O default volátil fornece um UUID por linha preexistente e por inserção.
alter table public.entries
  add column revision bigint not null default 0,
  add column incarnation uuid not null default pg_catalog.gen_random_uuid(),
  add constraint entries_h22_revision_safe_check
    check (revision between 0 and 9007199254740991);

create function public.entries_h22_cas_tokens() returns trigger
language plpgsql set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.revision := 0;
    new.incarnation := pg_catalog.gen_random_uuid();
  else
    -- PostgREST pode expor bigint como número JSON; acima deste limite o
    -- JavaScript não representa todos os inteiros exatamente.
    if old.revision >= 9007199254740991 then
      raise exception using errcode = '22003', message = 'H22: overflow da revisão de entries.';
    end if;
    new.revision := old.revision + 1;
    new.incarnation := old.incarnation;
  end if;
  return new;
end
$function$;

-- H11 é executada antes deste trigger; não há outros triggers de usuário.
create trigger entries_h22_cas_tokens before insert or update on public.entries
  for each row execute function public.entries_h22_cas_tokens();

commit;
