-- H17: fatia local desativada. Exige schema.sql; não aplicar sem autorização.
-- Texto livre não deve conter contatos ou dados sensíveis.
-- Nenhum grant de ativação está incluído nesta migração.
begin;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  area text not null check (area in ('casamento', 'apartamento')),
  name text not null check (
    name = btrim(name, E' \t\n\r\f' || chr(11) || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
    and char_length(name) between 1 and 120),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (space_id, area, id)
);

create table public.supplier_proposals (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  area text not null check (area in ('casamento', 'apartamento')),
  supplier_id uuid not null,
  description text not null check (
    description = btrim(description, E' \t\n\r\f' || chr(11) || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
    and char_length(description) between 1 and 4000),
  amount_cents bigint check (amount_cents between 0 and 9000000000000),
  valid_until date check (valid_until between date '0001-01-01' and date '9999-12-31'),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (space_id, area, supplier_id)
    references public.suppliers(space_id, area, id) on delete no action
);
create index supplier_proposals_supplier_idx on public.supplier_proposals(space_id, area, supplier_id);
create index supplier_proposals_area_id_idx on public.supplier_proposals(space_id, area, id);

alter table public.suppliers enable row level security;
alter table public.supplier_proposals enable row level security;
revoke all on public.suppliers, public.supplier_proposals from public, anon, authenticated;

-- A revogação direta não remove privilégios herdados de outros papéis.
do $$
declare
  app_role text;
  table_name text;
  privilege_name text;
begin
  foreach app_role in array array['anon', 'authenticated'] loop
    foreach table_name in array array['public.suppliers', 'public.supplier_proposals'] loop
      foreach privilege_name in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
        if has_table_privilege(app_role, table_name, privilege_name) then
          raise exception 'Privilégio herdado em % para %. Revise os papéis antes da migração.', table_name, app_role;
        end if;
      end loop;
    end loop;
  end loop;
end
$$;

create policy "members read suppliers" on public.suppliers for select to authenticated
  using (public.my_space_role(space_id) is not null);
create policy "editors add suppliers" on public.suppliers for insert to authenticated
  with check (public.my_space_role(space_id) in ('owner', 'editor') and created_by = auth.uid());
create policy "editors update suppliers" on public.suppliers for update to authenticated
  using (public.my_space_role(space_id) in ('owner', 'editor'))
  with check (public.my_space_role(space_id) in ('owner', 'editor'));
create policy "editors delete suppliers" on public.suppliers for delete to authenticated
  using (public.my_space_role(space_id) in ('owner', 'editor'));

create policy "members read supplier proposals" on public.supplier_proposals for select to authenticated
  using (public.my_space_role(space_id) is not null);
create policy "editors add supplier proposals" on public.supplier_proposals for insert to authenticated
  with check (public.my_space_role(space_id) in ('owner', 'editor') and created_by = auth.uid());
create policy "editors update supplier proposals" on public.supplier_proposals for update to authenticated
  using (public.my_space_role(space_id) in ('owner', 'editor'))
  with check (public.my_space_role(space_id) in ('owner', 'editor'));
create policy "editors delete supplier proposals" on public.supplier_proposals for delete to authenticated
  using (public.my_space_role(space_id) in ('owner', 'editor'));

create function public.guard_supplier_identity() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.space_id is distinct from old.space_id
    or new.area is distinct from old.area or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Identidade imutável.';
  end if;
  return new;
end
$$;
create function public.guard_supplier_proposal_identity() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.space_id is distinct from old.space_id
    or new.area is distinct from old.area or new.supplier_id is distinct from old.supplier_id
    or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Identidade imutável.';
  end if;
  return new;
end
$$;
revoke all on function public.guard_supplier_identity(), public.guard_supplier_proposal_identity()
  from public, anon, authenticated;
create trigger suppliers_guard_identity before update on public.suppliers
  for each row execute function public.guard_supplier_identity();
create trigger supplier_proposals_guard_identity before update on public.supplier_proposals
  for each row execute function public.guard_supplier_proposal_identity();
commit;
