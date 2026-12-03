-- Sejane REE Review: repair emoji reactions for community and private chat.
-- Run this in Supabase SQL Editor using the project owner account.

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (length(emoji) <= 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create table if not exists public.community_message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.community_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (length(emoji) <= 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

alter table public.message_reactions enable row level security;
alter table public.community_message_reactions enable row level security;

drop policy if exists "Message participants read reactions" on public.message_reactions;
create policy "Message participants read reactions" on public.message_reactions
for select to authenticated using (
  exists (select 1 from public.messages m
    where m.id = message_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid()))
);

drop policy if exists "Users add own message reactions" on public.message_reactions;
create policy "Users add own message reactions" on public.message_reactions
for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.messages m
    where m.id = message_id and (m.sender_id = auth.uid() or m.receiver_id = auth.uid()))
);

drop policy if exists "Users remove own message reactions" on public.message_reactions;
create policy "Users remove own message reactions" on public.message_reactions
for delete to authenticated using (user_id = auth.uid());

drop policy if exists "Community reactions readable" on public.community_message_reactions;
create policy "Community reactions readable" on public.community_message_reactions
for select to authenticated using (true);

drop policy if exists "Users add community reactions" on public.community_message_reactions;
create policy "Users add community reactions" on public.community_message_reactions
for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Users remove community reactions" on public.community_message_reactions;
create policy "Users remove community reactions" on public.community_message_reactions
for delete to authenticated using (user_id = auth.uid());

create index if not exists message_reactions_message_id_idx
  on public.message_reactions(message_id);
create index if not exists community_message_reactions_message_id_idx
  on public.community_message_reactions(message_id);

do $$ begin
  alter publication supabase_realtime add table public.message_reactions;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.community_message_reactions;
exception when duplicate_object then null; when undefined_object then null; end $$;

notify pgrst, 'reload schema';
