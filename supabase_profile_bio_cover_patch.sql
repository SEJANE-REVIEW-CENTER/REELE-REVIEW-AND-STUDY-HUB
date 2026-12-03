-- Sejane REE profile extension: run in Supabase SQL Editor.
-- Adds optional profile biography and cover photo URL fields.
alter table public.profiles
  add column if not exists bio text not null default '',
  add column if not exists cover_url text not null default '';
notify pgrst, 'reload schema';
