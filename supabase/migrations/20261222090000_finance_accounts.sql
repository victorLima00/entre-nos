-- Incremento aditivo H11. Não executado automaticamente.
-- Pré-requisito: schema.sql existente, inclusive my_space_role e entries.
-- Antes de aplicar: backup restaurável e validação de RLS/concorrência em ambiente isolado.
begin;

-- A lista de espaços do btrim inclui os caracteres removidos pelo trim do JavaScript.
create table public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null check (name = btrim(name, E' \t\n\r\f' || chr(11) || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') and name !~ '^[[:space:]]|[[:space:]]$' and char_length(name) between 1 and 120 and name ~ '[^[:space:]]'),
  type text not null check (type in ('dinheiro', 'conta_corrente', 'poupanca')),
  institution text not null default '' check (institution = btrim(institution, E' \t\n\r\f' || chr(11) || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') and institution !~ '^[[:space:]]|[[:space:]]$' and char_length(institution) <= 120),
  archived_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (space_id, id)
);

alter table public.finance_accounts enable row level security;
revoke all on public.finance_accounts from public, anon, authenticated;
grant select, insert, update on public.finance_accounts to authenticated;

create policy "members read finance accounts" on public.finance_accounts for select to authenticated
  using (public.my_space_role(space_id) is not null);
create policy "editors add finance accounts" on public.finance_accounts for insert to authenticated
  with check (public.my_space_role(space_id) in ('owner', 'editor')
    and created_by = auth.uid() and archived_at is null);
create policy "editors update finance accounts" on public.finance_accounts for update to authenticated
  using (public.my_space_role(space_id) in ('owner', 'editor'))
  with check (public.my_space_role(space_id) in ('owner', 'editor'));

-- Uma conta arquivada é somente leitura; identidade e tipo não mudam.
create function public.guard_finance_account_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.archived_at is not null then
    raise exception 'Conta arquivada não pode ser alterada.';
  end if;
  if new.id is distinct from old.id or new.space_id is distinct from old.space_id
    or new.type is distinct from old.type or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Identidade e tipo da conta não podem ser alterados.';
  end if;
  return new;
end
$$;
create trigger finance_account_guard_update before update on public.finance_accounts
  for each row execute function public.guard_finance_account_update();

alter table public.entries add column finance_account_id uuid;
alter table public.entries add constraint entries_finance_account_space_fk
  foreign key (space_id, finance_account_id) references public.finance_accounts(space_id, id);
alter table public.entries add constraint entries_finance_account_kind_check
  check (finance_account_id is null or (area = 'financas' and kind in ('receita', 'despesa')));
create index entries_finance_account_idx on public.entries(space_id, finance_account_id)
  where finance_account_id is not null;

-- SHARE serializa uma nova associação com UPDATE de arquivamento. Atualizar
-- outros campos de uma entrada já vinculada não revalida o estado da conta.
create function public.guard_entry_finance_account() returns trigger
language plpgsql set search_path = ''
as $$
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
$$;
create trigger entries_guard_finance_account before insert or update on public.entries
  for each row execute function public.guard_entry_finance_account();

commit;
