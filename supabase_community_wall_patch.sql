-- SEJANE REE REVIEW: Community Wall (status posts, comments and emoji reactions)
-- Run in Supabase SQL Editor as the project owner.

create table if not exists public.wall_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);

create table if not exists public.wall_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.wall_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.wall_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.wall_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) <= 16),
  created_at timestamptz not null default now(),
  unique (post_id, user_id, emoji)
);

alter table public.wall_posts enable row level security;
alter table public.wall_comments enable row level security;
alter table public.wall_reactions enable row level security;

drop policy if exists "Wall posts readable by signed-in users" on public.wall_posts;
create policy "Wall posts readable by signed-in users" on public.wall_posts
for select to authenticated using (true);
drop policy if exists "Users publish own wall posts" on public.wall_posts;
create policy "Users publish own wall posts" on public.wall_posts
for insert to authenticated with check (author_id = auth.uid());
drop policy if exists "Users delete own wall posts" on public.wall_posts;
create policy "Users delete own wall posts" on public.wall_posts
for delete to authenticated using (author_id = auth.uid());

drop policy if exists "Wall comments readable by signed-in users" on public.wall_comments;
create policy "Wall comments readable by signed-in users" on public.wall_comments
for select to authenticated using (true);
drop policy if exists "Users add own wall comments" on public.wall_comments;
create policy "Users add own wall comments" on public.wall_comments
for insert to authenticated with check (author_id = auth.uid());
drop policy if exists "Users delete own wall comments" on public.wall_comments;
create policy "Users delete own wall comments" on public.wall_comments
for delete to authenticated using (author_id = auth.uid());

drop policy if exists "Wall reactions readable by signed-in users" on public.wall_reactions;
create policy "Wall reactions readable by signed-in users" on public.wall_reactions
for select to authenticated using (true);
drop policy if exists "Users add own wall reactions" on public.wall_reactions;
create policy "Users add own wall reactions" on public.wall_reactions
for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Users remove own wall reactions" on public.wall_reactions;
create policy "Users remove own wall reactions" on public.wall_reactions
for delete to authenticated using (user_id = auth.uid());

create index if not exists wall_posts_created_at_idx on public.wall_posts(created_at desc);
create index if not exists wall_comments_post_id_idx on public.wall_comments(post_id, created_at);
create index if not exists wall_reactions_post_id_idx on public.wall_reactions(post_id);
notify pgrst, 'reload schema';
