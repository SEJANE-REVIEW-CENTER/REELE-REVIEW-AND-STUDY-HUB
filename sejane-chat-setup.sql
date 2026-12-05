-- SEJANE Review Center: Group Chat database setup
-- Run this entire script in Supabase SQL Editor using the project owner role.

create table if not exists public.chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_group_members (
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.chat_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists chat_group_members_user_idx on public.chat_group_members(user_id);
create index if not exists chat_group_messages_group_created_idx on public.chat_group_messages(group_id, created_at);

create or replace function public.sejane_is_group_member(p_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_group_members where group_id = p_group_id and user_id = auth.uid());
$$;

create or replace function public.sejane_is_group_creator(p_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_groups where id = p_group_id and created_by = auth.uid());
$$;

revoke all on function public.sejane_is_group_member(uuid) from public;
revoke all on function public.sejane_is_group_creator(uuid) from public;
grant execute on function public.sejane_is_group_member(uuid) to authenticated;
grant execute on function public.sejane_is_group_creator(uuid) to authenticated;

alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.chat_group_messages enable row level security;

grant select, insert on public.chat_groups to authenticated;
grant select, insert on public.chat_group_members to authenticated;
grant select, insert on public.chat_group_messages to authenticated;

drop policy if exists "Members can view their groups" on public.chat_groups;
create policy "Members can view their groups" on public.chat_groups
for select to authenticated using (
  public.sejane_is_group_member(chat_groups.id)
);

drop policy if exists "Users can create groups" on public.chat_groups;
create policy "Users can create groups" on public.chat_groups
for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "Members can view group membership" on public.chat_group_members;
create policy "Members can view group membership" on public.chat_group_members
for select to authenticated using (
  public.sejane_is_group_member(chat_group_members.group_id)
);

drop policy if exists "Group creator can add members" on public.chat_group_members;
create policy "Group creator can add members" on public.chat_group_members
for insert to authenticated with check (
  public.sejane_is_group_creator(chat_group_members.group_id)
  or user_id = auth.uid()
);

drop policy if exists "Members can read group messages" on public.chat_group_messages;
create policy "Members can read group messages" on public.chat_group_messages
for select to authenticated using (
  public.sejane_is_group_member(chat_group_messages.group_id)
);

drop policy if exists "Members can send group messages" on public.chat_group_messages;
create policy "Members can send group messages" on public.chat_group_messages
for insert to authenticated with check (
  sender_id = auth.uid() and
  public.sejane_is_group_member(chat_group_messages.group_id)
);
