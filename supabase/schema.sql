-- Execute uma única vez no SQL Editor de um projeto Supabase novo.
create extension if not exists pgcrypto;

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.space_members (
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (space_id, user_id)
);

create table public.space_invitations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  role text not null check (role in ('editor', 'viewer')),
  created_at timestamptz not null default now(),
  unique (space_id, email)
);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  area text not null check (area in ('financas', 'casamento', 'apartamento', 'trabalho')),
  kind text not null check (kind in ('receita', 'despesa', 'tarefa', 'nota')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  category text not null default '' check (char_length(category) <= 80),
  details text not null default '' check (char_length(details) <= 4000),
  entry_date date,
  amount_cents bigint check (amount_cents between 1 and 9000000000000),
  done boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check ((area = 'financas' and kind in ('receita', 'despesa') and amount_cents is not null and entry_date is not null)
    or (kind in ('tarefa', 'nota') and amount_cents is null))
);
create index entries_space_area_date_idx on public.entries(space_id, area, entry_date);

alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.space_invitations enable row level security;
alter table public.entries enable row level security;

-- Definer functions avoid recursive membership policies. No caller-supplied user id.
create function public.my_space_role(target_space uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select role from public.space_members
  where space_id = target_space and user_id = auth.uid()
$$;

create function public.my_verified_email() returns text
language sql stable security definer set search_path = ''
as $$
  select lower(email) from auth.users
  where id = auth.uid() and email_confirmed_at is not null
$$;

revoke all on function public.my_space_role(uuid) from public;
revoke all on function public.my_verified_email() from public;
grant execute on function public.my_space_role(uuid), public.my_verified_email() to authenticated;

create policy "members read spaces" on public.spaces for select to authenticated
  using (public.my_space_role(id) is not null);
create policy "members read memberships" on public.space_members for select to authenticated
  using (public.my_space_role(space_id) is not null);
create policy "owners and invitees read invitations" on public.space_invitations for select to authenticated
  using (public.my_space_role(space_id) = 'owner' or email = public.my_verified_email());
create policy "owners invite" on public.space_invitations for insert to authenticated
  with check (public.my_space_role(space_id) = 'owner');
create policy "owners cancel invitations" on public.space_invitations for delete to authenticated
  using (public.my_space_role(space_id) = 'owner');
create policy "members read entries" on public.entries for select to authenticated
  using (public.my_space_role(space_id) is not null);
create policy "editors add entries" on public.entries for insert to authenticated
  with check (public.my_space_role(space_id) in ('owner', 'editor') and created_by = auth.uid());
create policy "editors update entries" on public.entries for update to authenticated
  using (public.my_space_role(space_id) in ('owner', 'editor'))
  with check (public.my_space_role(space_id) in ('owner', 'editor'));
create policy "editors delete entries" on public.entries for delete to authenticated
  using (public.my_space_role(space_id) in ('owner', 'editor'));

create function public.create_space(space_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare new_id uuid;
begin
  if auth.uid() is null or public.my_verified_email() is null then
    raise exception 'É necessário entrar com e-mail confirmado.';
  end if;
  insert into public.spaces(name, owner_id) values (btrim(space_name), auth.uid())
    returning id into new_id;
  insert into public.space_members(space_id, user_id, role) values (new_id, auth.uid(), 'owner');
  return new_id;
end
$$;

create function public.accept_invitation(invitation_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare invite public.space_invitations%rowtype;
begin
  select * into invite from public.space_invitations
    where id = invitation_id and email = public.my_verified_email() for update;
  if not found then raise exception 'Convite não encontrado ou e-mail não confirmado.'; end if;
  insert into public.space_members(space_id, user_id, role)
    values (invite.space_id, auth.uid(), invite.role)
    on conflict (space_id, user_id) do nothing;
  delete from public.space_invitations where id = invite.id;
  return invite.space_id;
end
$$;

create function public.remove_member(target_space uuid, target_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if public.my_space_role(target_space) is distinct from 'owner' then
    raise exception 'Somente o proprietário pode remover participantes.';
  end if;
  if target_user = auth.uid() then raise exception 'O proprietário não pode remover a si mesmo.'; end if;
  delete from public.space_members where space_id = target_space and user_id = target_user;
  if not found then raise exception 'Participante não encontrado.'; end if;
end
$$;

revoke all on function public.create_space(text), public.accept_invitation(uuid), public.remove_member(uuid, uuid) from public;
grant execute on function public.create_space(text), public.accept_invitation(uuid), public.remove_member(uuid, uuid) to authenticated;
grant select on public.spaces, public.space_members to authenticated;
grant select, insert, delete on public.space_invitations to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
