-- Sejane REE Review: CEO registration/login dashboard + safe public reviewee profiles
-- Run this in Supabase SQL Editor using the project's SQL Editor (owner privileges).

-- Public profile fields only. Private fields such as birthday and address are deliberately excluded.
alter table public.profiles
  add column if not exists bio text not null default '',
  add column if not exists cover_url text not null default '';

create or replace view public.reviewee_directory
with (security_invoker = false)
as
select
  id,
  display_name,
  nickname,
  avatar_url,
  cover_url,
  bio,
  school,
  role
from public.profiles;

grant select on public.reviewee_directory to authenticated;

-- Record sign-ups and actual Supabase Auth last-sign-in updates.
create table if not exists public.ceo_member_activity (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  email text,
  event_type text not null check (event_type in ('signup', 'login')),
  created_at timestamptz not null default now()
);

create index if not exists ceo_member_activity_created_at_idx
  on public.ceo_member_activity (created_at desc);
create index if not exists ceo_member_activity_user_id_idx
  on public.ceo_member_activity (user_id);

alter table public.ceo_member_activity enable row level security;
drop policy if exists "CEO can read member activity" on public.ceo_member_activity;
create policy "CEO can read member activity"
  on public.ceo_member_activity
  for select to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'andriesejane8@gmail.com');

create or replace function public.log_sejane_member_signup()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  insert into public.ceo_member_activity (user_id, email, event_type)
  values (new.id, new.email, 'signup');
  return new;
end;
$$;

create or replace function public.log_sejane_member_login()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at
     and new.last_sign_in_at is not null then
    insert into public.ceo_member_activity (user_id, email, event_type)
    values (new.id, new.email, 'login');
  end if;
  return new;
end;
$$;

drop trigger if exists sejane_auth_user_signup_log on auth.users;
create trigger sejane_auth_user_signup_log
after insert on auth.users
for each row execute function public.log_sejane_member_signup();

drop trigger if exists sejane_auth_user_login_log on auth.users;
create trigger sejane_auth_user_login_log
after update of last_sign_in_at on auth.users
for each row execute function public.log_sejane_member_login();

-- Backfill existing accounts so the CEO can see users who registered before this patch.
insert into public.ceo_member_activity (user_id, email, event_type, created_at)
select u.id, u.email, 'signup', coalesce(u.created_at, now())
from auth.users u
where not exists (
  select 1 from public.ceo_member_activity a
  where a.user_id = u.id and a.event_type = 'signup'
);

notify pgrst, 'reload schema';
