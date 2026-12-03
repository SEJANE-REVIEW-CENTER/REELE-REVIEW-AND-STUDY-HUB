-- Sejane REE Review: announcements mailbox + battle history controls
-- Run in Supabase SQL Editor after the existing challenge migrations.

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (length(title) between 1 and 140),
  body text not null check (length(body) between 1 and 6000),
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "Announcements readable by signed in users" on public.announcements;
create policy "Announcements readable by signed in users"
  on public.announcements for select to authenticated using (true);
drop policy if exists "CEO publishes announcements" on public.announcements;
create policy "CEO publishes announcements"
  on public.announcements for insert to authenticated
  with check (
    author_id = auth.uid()
    and (lower(coalesce(auth.jwt()->>'email','')) = 'andriesejane8@gmail.com'
      or exists (select 1 from public.profiles p where p.id = auth.uid() and lower(p.role) = 'ceo'))
  );

-- Battle-history removal is account-local in the browser, so it does not delete
-- the other participant's shared match record.

-- Ensure the fields used by the updated match lifecycle exist.
alter table public.challenges
  add column if not exists challenger_finished boolean not null default false,
  add column if not exists opponent_finished boolean not null default false,
  add column if not exists winner_id uuid references public.profiles(id) on delete set null,
  add column if not exists completed_at timestamptz;
notify pgrst, 'reload schema';
