-- =============================================================
-- Tasky – Supabase schema for team categories (made by phenta23)
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run again after updates.
--
-- Roles:  leader       – created the category; manages everything
--         contributor  – edits tasks/notes, invites people, manages non-leaders
--         viewer       – can see everything, cannot change anything
-- =============================================================

-- ---------- Tables ----------
create table if not exists public.team_categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'New team category',
  color       text not null default '#c9d4e6',
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.team_categories add column if not exists deleted_at timestamptz;
alter table public.team_categories add column if not exists view_code text unique default upper(substr(md5(random()::text), 1, 6));
update public.team_categories set view_code = upper(substr(md5(random()::text), 1, 6)) where view_code is null;

create table if not exists public.team_members (
  category_id  uuid not null references public.team_categories on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  display_name text,
  role         text not null default 'contributor',
  joined_at    timestamptz not null default now(),
  primary key (category_id, user_id)
);
update public.team_members set role = 'leader' where role = 'owner';
update public.team_members set role = 'contributor' where role = 'member';
alter table public.team_members alter column role set default 'contributor';

create table if not exists public.team_tasks (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.team_categories on delete cascade,
  text        text not null,
  done        boolean not null default false,
  notes       text not null default '',
  created_by  uuid default auth.uid() references auth.users on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.team_invites (
  category_id uuid not null references public.team_categories on delete cascade,
  email       text not null,
  invited_by  uuid default auth.uid() references auth.users on delete set null,
  created_at  timestamptz not null default now(),
  primary key (category_id, email)
);
alter table public.team_invites add column if not exists role text not null default 'contributor';

-- shared order of tasks (drag and drop)
alter table public.team_tasks add column if not exists position double precision not null default 0;

-- subtasks: a task can belong to a parent task
alter table public.team_tasks add column if not exists parent_id uuid references public.team_tasks(id) on delete cascade;
create index if not exists team_tasks_parent_idx on public.team_tasks (parent_id);

-- optional color of a task (same palette as categories)
alter table public.team_tasks add column if not exists color text;

-- pinned tasks are shown on top
alter table public.team_tasks add column if not exists pinned boolean not null default false;

-- who edited a task last (shown with their profile picture)
alter table public.team_tasks add column if not exists updated_by uuid references auth.users on delete set null;

-- public profile: nickname + Google profile picture (never the email)
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  nickname   text,
  avatar_url text,
  updated_at timestamptz not null default now()
);

create index if not exists team_tasks_category_idx on public.team_tasks (category_id);
create index if not exists team_members_user_idx on public.team_members (user_id);

-- ---------- Helpers ----------
create or replace function public.is_team_member(cat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where category_id = cat and user_id = auth.uid());
$$;

create or replace function public.can_edit_team(cat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members
                 where category_id = cat and user_id = auth.uid() and role in ('leader', 'contributor'));
$$;

-- ---------- Creator becomes the leader ----------
create or replace function public.add_owner_as_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into team_members (category_id, user_id, display_name, role)
  values (new.id, new.owner_id,
          coalesce((select nickname from profiles where id = new.owner_id),
                   (select raw_user_meta_data->>'full_name' from auth.users where id = new.owner_id),
                   'Member'),
          'leader');
  return new;
end; $$;

drop trigger if exists on_team_category_created on public.team_categories;
create trigger on_team_category_created
  after insert on public.team_categories
  for each row execute function public.add_owner_as_member();

-- ---------- Only the leader may archive/restore or change ownership ----------
create or replace function public.protect_category()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'The leader cannot be changed';
  end if;
  if new.deleted_at is distinct from old.deleted_at and old.owner_id <> auth.uid() then
    raise exception 'Only the leader can delete or restore this category';
  end if;
  if (new.invite_code is distinct from old.invite_code or new.view_code is distinct from old.view_code)
     and not public.can_edit_team(old.id) then
    raise exception 'Not allowed';
  end if;
  return new;
end; $$;

drop trigger if exists on_team_category_update on public.team_categories;
create trigger on_team_category_update
  before update on public.team_categories
  for each row execute function public.protect_category();

-- ---------- Join with a code (contributor code or view-only code) ----------
create or replace function public.join_team(p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid; r text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id, case when invite_code = upper(trim(p_code)) then 'contributor' else 'viewer' end
    into cid, r
    from team_categories
   where (invite_code = upper(trim(p_code)) or view_code = upper(trim(p_code))) and deleted_at is null;
  if cid is null then raise exception 'Invalid invite code'; end if;
  insert into team_members (category_id, user_id, display_name, role)
  values (cid, auth.uid(), nullif(trim(p_name), ''), r)
  on conflict (category_id, user_id) do update
    set display_name = coalesce(excluded.display_name, team_members.display_name);
  return cid;
end; $$;

-- ---------- Accept email invitations ----------
create or replace function public.accept_invites(p_name text)
returns integer language plpgsql security definer set search_path = public as $$
declare em text; n integer;
begin
  if auth.uid() is null then return 0; end if;
  select lower(email) into em from auth.users where id = auth.uid();
  insert into team_members (category_id, user_id, display_name, role)
    select i.category_id, auth.uid(), nullif(trim(p_name), ''), i.role
    from team_invites i join team_categories c on c.id = i.category_id
    where lower(i.email) = em and c.deleted_at is null
  on conflict (category_id, user_id) do nothing;
  get diagnostics n = row_count;
  delete from team_invites where lower(email) = em;
  return n;
end; $$;

-- ---------- Member management ----------
create or replace function public.set_my_name(p_category uuid, p_name text)
returns void language sql security definer set search_path = public as $$
  update team_members set display_name = nullif(trim(p_name), '')
   where category_id = p_category and user_id = auth.uid();
$$;

create or replace function public.set_member_role(p_category uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_role not in ('contributor', 'viewer') then raise exception 'Invalid role'; end if;
  if not public.can_edit_team(p_category) then raise exception 'Not allowed'; end if;
  if exists (select 1 from team_members where category_id = p_category and user_id = p_user and role = 'leader') then
    raise exception 'The leader''s role cannot be changed';
  end if;
  update team_members set role = p_role where category_id = p_category and user_id = p_user;
end; $$;

create or replace function public.remove_member(p_category uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from team_members where category_id = p_category and user_id = p_user and role = 'leader') then
    raise exception 'The leader cannot be removed';
  end if;
  if p_user <> auth.uid() and not public.can_edit_team(p_category) then raise exception 'Not allowed'; end if;
  delete from team_members where category_id = p_category and user_id = p_user;
end; $$;

-- ---------- Reorder tasks (drag and drop, seen by everyone in the project) ----------
create or replace function public.reorder_tasks(p_category uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_team(p_category) then raise exception 'Not allowed'; end if;
  update team_tasks t set position = x.ord
    from unnest(p_ids) with ordinality as x(id, ord)
   where t.id = x.id and t.category_id = p_category;
end; $$;

-- ---------- Last editor of a task ----------
create or replace function public.stamp_task()
returns trigger language plpgsql as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end; $$;

drop trigger if exists on_team_task_write on public.team_tasks;
create trigger on_team_task_write
  before insert or update of text, done, notes on public.team_tasks
  for each row execute function public.stamp_task();

-- ---------- Privacy helpers ----------
-- users who share at least one project can see each other's nickname and picture
create or replace function public.shares_team(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from team_members a join team_members b on a.category_id = b.category_id
     where a.user_id = auth.uid() and b.user_id = other);
$$;

create or replace function public.is_team_leader(cat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_categories where id = cat and owner_id = auth.uid());
$$;

-- emails of the members: only the project leader may read them
create or replace function public.get_member_emails(p_category uuid)
returns table (user_id uuid, email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_team_leader(p_category) then raise exception 'Only the leader can see emails'; end if;
  return query
    select m.user_id, u.email::text from team_members m join auth.users u on u.id = m.user_id
     where m.category_id = p_category;
end; $$;

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
drop policy if exists "see co-members"   on public.profiles;
drop policy if exists "edit own profile" on public.profiles;
drop policy if exists "create own profile" on public.profiles;
create policy "see co-members"     on public.profiles for select using (public.shares_team(id));
create policy "create own profile" on public.profiles for insert with check (id = auth.uid());
create policy "edit own profile"   on public.profiles for update using (id = auth.uid());

alter table public.team_categories enable row level security;
alter table public.team_members    enable row level security;
alter table public.team_tasks      enable row level security;
alter table public.team_invites    enable row level security;

drop policy if exists "members read categories"   on public.team_categories;
drop policy if exists "users create categories"   on public.team_categories;
drop policy if exists "members update categories" on public.team_categories;
drop policy if exists "owner deletes category"    on public.team_categories;
create policy "members read categories"   on public.team_categories for select using (owner_id = auth.uid() or public.is_team_member(id));
create policy "users create categories"   on public.team_categories for insert with check (owner_id = auth.uid());
create policy "members update categories" on public.team_categories for update using (public.can_edit_team(id) or owner_id = auth.uid());
create policy "owner deletes category"    on public.team_categories for delete using (owner_id = auth.uid());

-- member changes only go through the functions above
drop policy if exists "members read members" on public.team_members;
drop policy if exists "users update own name" on public.team_members;
drop policy if exists "leave or remove"      on public.team_members;
create policy "members read members" on public.team_members for select using (public.is_team_member(category_id));

drop policy if exists "members manage tasks" on public.team_tasks;
drop policy if exists "members read tasks"   on public.team_tasks;
drop policy if exists "editors write tasks"  on public.team_tasks;
create policy "members read tasks"  on public.team_tasks for select using (public.is_team_member(category_id));
create policy "editors write tasks" on public.team_tasks for all
  using (public.can_edit_team(category_id)) with check (public.can_edit_team(category_id));

drop policy if exists "members manage invites" on public.team_invites;
drop policy if exists "members read invites"   on public.team_invites;
drop policy if exists "editors write invites"  on public.team_invites;
create policy "members read invites"  on public.team_invites for select using (public.is_team_leader(category_id));
create policy "editors write invites" on public.team_invites for all
  using (public.can_edit_team(category_id))
  with check (public.can_edit_team(category_id) and role in ('contributor', 'viewer'));

-- ---------- Realtime ----------
do $$
begin
  begin alter publication supabase_realtime add table public.team_categories; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.team_members;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.team_tasks;      exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles;        exception when duplicate_object then null; end;
end $$;

-- ---------- API access for signed-in users (Row Level Security above decides what they may see) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.team_categories, public.team_members, public.team_tasks,
  public.team_invites, public.profiles to authenticated;
revoke all on public.team_categories, public.team_members, public.team_tasks,
  public.team_invites, public.profiles from anon;
grant execute on function public.join_team(text, text), public.accept_invites(text), public.set_my_name(uuid, text),
  public.set_member_role(uuid, uuid, text), public.remove_member(uuid, uuid), public.reorder_tasks(uuid, uuid[]),
  public.get_member_emails(uuid) to authenticated;
