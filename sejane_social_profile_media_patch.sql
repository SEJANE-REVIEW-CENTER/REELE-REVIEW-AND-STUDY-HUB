-- SEJANE REELE & CELE HUB: PROFILE + SOCIAL + MEDIA PATCH
-- Run once in Supabase SQL Editor. Uses auth.uid(); never query auth.users from the browser.
create extension if not exists pgcrypto;

-- 1) Profiles: create if missing, then safely add app fields.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Reviewee',
  nickname text default '',
  location text default '',
  school text default '',
  birthday date,
  gender text default '',
  avatar_url text default '',
  cover_url text default '',
  bio text default '',
  role text not null default 'reviewee' check (role in ('reviewee','ceo')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists display_name text not null default 'Reviewee';
alter table public.profiles add column if not exists nickname text default '';
alter table public.profiles add column if not exists location text default '';
alter table public.profiles add column if not exists school text default '';
alter table public.profiles add column if not exists birthday date;
alter table public.profiles add column if not exists gender text default '';
alter table public.profiles add column if not exists avatar_url text default '';
alter table public.profiles add column if not exists cover_url text default '';
alter table public.profiles add column if not exists bio text default '';
alter table public.profiles add column if not exists role text not null default 'reviewee';
alter table public.profiles add column if not exists last_seen_at timestamptz;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- Keep the CEO designation controlled by the trusted signup trigger.
create or replace function public.protect_profile_role()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  if auth.uid() is not null then
    new.role := coalesce(old.role, 'reviewee');
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role before update on public.profiles
for each row execute function public.protect_profile_role();

create or replace function public.handle_new_user_profile()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  insert into public.profiles(id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1), 'Reviewee'),
    case when lower(coalesce(new.email,'')) = 'andriesejane8@gmail.com' then 'ceo' else 'reviewee' end
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute procedure public.handle_new_user_profile();

-- Backfill existing accounts without reading auth.users in the frontend.
insert into public.profiles(id, display_name, role)
select id, coalesce(raw_user_meta_data->>'display_name', split_part(email,'@',1), 'Reviewee'),
       case when lower(coalesce(email,''))='andriesejane8@gmail.com' then 'ceo' else 'reviewee' end
from auth.users
on conflict (id) do nothing;

alter table public.profiles enable row level security;
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated" on public.profiles for select to authenticated using (true);
drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles for insert to authenticated with check (id=auth.uid());
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());

-- The directory view exposes only safe profile fields and avoids auth.users permission errors.
create or replace view public.reviewee_directory
with (security_invoker=true) as
select id, display_name, nickname, location, school, gender, birthday,
       avatar_url, cover_url, bio, role, last_seen_at, created_at
from public.profiles;
grant select on public.reviewee_directory to authenticated;


-- Friend requests used by the Reviewees & Friends directory.
create table if not exists public.friend_requests (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.profiles(id) on delete cascade,
 receiver_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','declined')),
 created_at timestamptz not null default now(),
 constraint friend_requests_not_self check(sender_id<>receiver_id)
);
alter table public.friend_requests enable row level security;
drop policy if exists "friend_requests_read_participants" on public.friend_requests;
create policy "friend_requests_read_participants" on public.friend_requests for select to authenticated
using(sender_id=auth.uid() or receiver_id=auth.uid());
drop policy if exists "friend_requests_send_self" on public.friend_requests;
create policy "friend_requests_send_self" on public.friend_requests for insert to authenticated
with check(sender_id=auth.uid());
drop policy if exists "friend_requests_update_receiver" on public.friend_requests;
create policy "friend_requests_update_receiver" on public.friend_requests for update to authenticated
using(receiver_id=auth.uid()) with check(receiver_id=auth.uid());
drop policy if exists "friend_requests_delete_sender" on public.friend_requests;
create policy "friend_requests_delete_sender" on public.friend_requests for delete to authenticated
using(sender_id=auth.uid());

-- 2) Social wall posts, media attachments, comments and reactions.
create table if not exists public.wall_posts (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references public.profiles(id) on delete cascade,
 body text not null default '',
 media_url text,
 media_type text check (media_type is null or media_type in ('image','video')),
 created_at timestamptz not null default now(),
 constraint wall_posts_body_or_media check (length(trim(body))>0 or media_url is not null)
);
create table if not exists public.wall_comments (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.wall_posts(id) on delete cascade,
 author_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(length(trim(body))>0),
 created_at timestamptz not null default now()
);
create table if not exists public.wall_reactions (
 post_id uuid not null references public.wall_posts(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 emoji text not null check(emoji in ('👍','❤️','😂','🔥','👏')),
 created_at timestamptz not null default now(),
 primary key(post_id,user_id,emoji)
);
create table if not exists public.wall_comment_reactions (
 comment_id uuid not null references public.wall_comments(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 emoji text not null check(emoji in ('👍','❤️','😂','🔥','👏')),
 created_at timestamptz not null default now(),
 primary key(comment_id,user_id,emoji)
);
alter table public.wall_posts add column if not exists media_url text;
alter table public.wall_posts add column if not exists media_type text;
alter table public.wall_posts enable row level security;
alter table public.wall_comments enable row level security;
alter table public.wall_reactions enable row level security;
alter table public.wall_comment_reactions enable row level security;

drop policy if exists "wall_posts_read" on public.wall_posts;
create policy "wall_posts_read" on public.wall_posts for select to authenticated using (true);
drop policy if exists "wall_posts_insert_own" on public.wall_posts;
create policy "wall_posts_insert_own" on public.wall_posts for insert to authenticated with check(author_id=auth.uid());
drop policy if exists "wall_posts_delete_own" on public.wall_posts;
create policy "wall_posts_delete_own" on public.wall_posts for delete to authenticated using(author_id=auth.uid());
drop policy if exists "wall_comments_read" on public.wall_comments;
create policy "wall_comments_read" on public.wall_comments for select to authenticated using(true);
drop policy if exists "wall_comments_insert_own" on public.wall_comments;
create policy "wall_comments_insert_own" on public.wall_comments for insert to authenticated with check(author_id=auth.uid());
drop policy if exists "wall_comments_delete_own_or_post_owner" on public.wall_comments;
create policy "wall_comments_delete_own_or_post_owner" on public.wall_comments for delete to authenticated using(
 author_id=auth.uid() or exists(select 1 from public.wall_posts p where p.id=post_id and p.author_id=auth.uid())
);
drop policy if exists "wall_reactions_read" on public.wall_reactions;
create policy "wall_reactions_read" on public.wall_reactions for select to authenticated using(true);
drop policy if exists "wall_reactions_insert_own" on public.wall_reactions;
create policy "wall_reactions_insert_own" on public.wall_reactions for insert to authenticated with check(user_id=auth.uid());
drop policy if exists "wall_reactions_delete_own" on public.wall_reactions;
create policy "wall_reactions_delete_own" on public.wall_reactions for delete to authenticated using(user_id=auth.uid());
drop policy if exists "wall_comment_reactions_read" on public.wall_comment_reactions;
create policy "wall_comment_reactions_read" on public.wall_comment_reactions for select to authenticated using(true);
drop policy if exists "wall_comment_reactions_insert_own" on public.wall_comment_reactions;
create policy "wall_comment_reactions_insert_own" on public.wall_comment_reactions for insert to authenticated with check(user_id=auth.uid());
drop policy if exists "wall_comment_reactions_delete_own" on public.wall_comment_reactions;
create policy "wall_comment_reactions_delete_own" on public.wall_comment_reactions for delete to authenticated using(user_id=auth.uid());

-- 3) Stories expire after 24 hours; media is stored in Supabase Storage.
create table if not exists public.wall_stories (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references public.profiles(id) on delete cascade,
 media_url text not null,
 media_type text not null check(media_type in ('image','video')),
 caption text default '',
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '24 hours')
);
alter table public.wall_stories enable row level security;
drop policy if exists "stories_read_active" on public.wall_stories;
create policy "stories_read_active" on public.wall_stories for select to authenticated using(expires_at>now());
drop policy if exists "stories_insert_own" on public.wall_stories;
create policy "stories_insert_own" on public.wall_stories for insert to authenticated with check(author_id=auth.uid());
drop policy if exists "stories_delete_own" on public.wall_stories;
create policy "stories_delete_own" on public.wall_stories for delete to authenticated using(author_id=auth.uid());

-- 4) Music and video hub metadata.
create table if not exists public.hub_media (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 title text not null,
 kind text not null check(kind in ('audio','video')),
 media_url text not null,
 created_at timestamptz not null default now()
);
alter table public.hub_media enable row level security;
drop policy if exists "hub_media_read" on public.hub_media;
create policy "hub_media_read" on public.hub_media for select to authenticated using(true);
drop policy if exists "hub_media_insert_own" on public.hub_media;
create policy "hub_media_insert_own" on public.hub_media for insert to authenticated with check(owner_id=auth.uid());
drop policy if exists "hub_media_delete_own" on public.hub_media;
create policy "hub_media_delete_own" on public.hub_media for delete to authenticated using(owner_id=auth.uid());

-- 5) Organization chart tables and optional member photo URL.
create table if not exists public.organization_about (
 id integer primary key default 1 check(id=1),
 background text default '',
 updated_at timestamptz not null default now()
);
create table if not exists public.organization_members (
 id uuid primary key default gen_random_uuid(),
 role text not null,
 name text not null,
 background text default '',
 avatar_url text default '',
 sort_order bigint not null default 0,
 created_at timestamptz not null default now()
);
alter table public.organization_members add column if not exists avatar_url text;
alter table public.organization_about enable row level security;
alter table public.organization_members enable row level security;
drop policy if exists "organization_about_read" on public.organization_about;
create policy "organization_about_read" on public.organization_about for select to authenticated using(true);
drop policy if exists "organization_members_read" on public.organization_members;
create policy "organization_members_read" on public.organization_members for select to authenticated using(true);
drop policy if exists "organization_about_ceo_write" on public.organization_about;
create policy "organization_about_ceo_write" on public.organization_about for all to authenticated
using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='ceo'))
with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='ceo'));
drop policy if exists "organization_members_ceo_write" on public.organization_members;
create policy "organization_members_ceo_write" on public.organization_members for all to authenticated
using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='ceo'))
with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='ceo'));

-- 6) Storage bucket for wall photos/videos, stories, hub audio/video and org photos.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('community-media','community-media',true,104857600,
 array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/mpeg','audio/mp4','audio/wav','audio/ogg'])
on conflict(id) do update set public=true, file_size_limit=104857600;

drop policy if exists "community_media_public_read" on storage.objects;
create policy "community_media_public_read" on storage.objects for select to public
using(bucket_id='community-media');
drop policy if exists "community_media_auth_upload" on storage.objects;
create policy "community_media_auth_upload" on storage.objects for insert to authenticated
with check(bucket_id='community-media' and (
  (storage.foldername(name))[2]=auth.uid()::text
  or ((storage.foldername(name))[1]='organization' and exists(
    select 1 from public.profiles p where p.id=auth.uid() and p.role='ceo'
  ))
));
drop policy if exists "community_media_owner_delete" on storage.objects;
create policy "community_media_owner_delete" on storage.objects for delete to authenticated
using(bucket_id='community-media' and owner=auth.uid()::text);

-- 7) Realtime is optional but useful for social feed and messaging.
-- Enable Realtime for wall_posts, wall_comments, wall_reactions and wall_stories in
-- Supabase Dashboard > Database > Publications if live updates are desired.
