-- SEJANE REE REVIEW AND STUDY HUB
-- CEO-controlled membership approval
-- Run this entire script in Supabase SQL Editor as the project owner.

create table if not exists public.membership_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id)
);

alter table public.membership_requests enable row level security;

-- Only the configured CEO can read the request directory.
drop policy if exists "CEO can read membership requests" on public.membership_requests;
create policy "CEO can read membership requests"
on public.membership_requests
for select
to authenticated
using (lower(coalesce(auth.email(), '')) = 'andriesejane8@gmail.com');

revoke all on public.membership_requests from anon, authenticated;
grant select on public.membership_requests to authenticated;

-- Queue all accounts that already existed before installation for CEO review.
-- Only the configured CEO account is automatically approved.
insert into public.membership_requests (user_id, email, display_name, status, reviewed_at)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'display_name', split_part(u.email, '@', 1)),
  case when lower(coalesce(u.email, '')) = 'andriesejane8@gmail.com' then 'approved' else 'pending' end,
  case when lower(coalesce(u.email, '')) = 'andriesejane8@gmail.com' then now() else null end
from auth.users u
on conflict (user_id) do nothing;

-- Every account created after installation is pending, except the CEO account.
create or replace function public.create_membership_request_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  insert into public.membership_requests
    (user_id, email, display_name, status, reviewed_at)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)),
    case
      when lower(coalesce(new.email, '')) = 'andriesejane8@gmail.com' then 'approved'
      else 'pending'
    end,
    case
      when lower(coalesce(new.email, '')) = 'andriesejane8@gmail.com' then now()
      else null
    end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists sejane_create_membership_request on auth.users;
create trigger sejane_create_membership_request
after insert on auth.users
for each row execute function public.create_membership_request_for_new_user();

-- Client-side gate: returns only the current user's status.
create or replace function public.get_my_membership_status()
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  member_status text;
begin
  if auth.uid() is null then
    return 'unauthenticated';
  end if;

  if lower(coalesce(auth.email(), '')) = 'andriesejane8@gmail.com' then
    return 'approved';
  end if;

  select status into member_status
  from public.membership_requests
  where user_id = auth.uid();

  return coalesce(member_status, 'pending');
end;
$$;

-- Only the CEO can approve a pending request.
create or replace function public.approve_membership_request(target_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  changed integer;
begin
  if auth.uid() is null
     or lower(coalesce(auth.email(), '')) <> 'andriesejane8@gmail.com' then
    raise exception 'CEO access is required to approve members';
  end if;

  update public.membership_requests
  set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid()
  where user_id = target_user_id and status = 'pending';

  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

-- Only the CEO can reject a pending request.
create or replace function public.reject_membership_request(target_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  changed integer;
begin
  if auth.uid() is null
     or lower(coalesce(auth.email(), '')) <> 'andriesejane8@gmail.com' then
    raise exception 'CEO access is required to reject membership requests';
  end if;

  update public.membership_requests
  set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid()
  where user_id = target_user_id and status = 'pending';

  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke all on function public.get_my_membership_status() from public, anon;
revoke all on function public.approve_membership_request(uuid) from public, anon;
revoke all on function public.reject_membership_request(uuid) from public, anon;
grant execute on function public.get_my_membership_status() to authenticated;
grant execute on function public.approve_membership_request(uuid) to authenticated;
grant execute on function public.reject_membership_request(uuid) to authenticated;



-- Database-level enforcement: a pending/rejected account cannot query or modify
-- application tables through the Supabase Data API, even if it bypasses the UI.
create or replace function public.is_current_user_approved()
returns boolean
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  member_status text;
begin
  if auth.uid() is null then
    return false;
  end if;

  if lower(coalesce(auth.email(), '')) = 'andriesejane8@gmail.com' then
    return true;
  end if;

  select status into member_status
  from public.membership_requests
  where user_id = auth.uid();

  return member_status = 'approved';
end;
$$;

revoke all on function public.is_current_user_approved() from public, anon;
grant execute on function public.is_current_user_approved() to authenticated;

-- Remove anonymous table access because this application requires a signed-in,
-- CEO-approved account. Existing authenticated-user grants and policies remain.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Add a RESTRICTIVE policy to every public application table. Restrictive
-- policies are ANDed with existing permissive policies, so existing feature
-- policies remain in place but cannot grant access to pending/rejected users.
do $$
declare
  t record;
begin
  for t in
    select schemaname, tablename
    from pg_tables
    where schemaname = 'public'
      and tablename <> 'membership_requests'
  loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
    execute format('drop policy if exists sejane_approved_members_only on %I.%I', t.schemaname, t.tablename);
    execute format(
      'create policy sejane_approved_members_only on %I.%I as restrictive for all to authenticated using (public.is_current_user_approved()) with check (public.is_current_user_approved())',
      t.schemaname, t.tablename
    );
  end loop;
end;
$$;
