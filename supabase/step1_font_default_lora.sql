-- NoteRoom - Step 1 Update: Make Lora the default font
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- What this script does:
-- 1. Changes the default value of public.profiles.font from 'georgia' to 'lora'.
-- 2. Updates existing profiles that still have 'georgia' to 'lora'.
-- 3. Updates handle_new_user() so new signups default to 'lora' (Georgia remains one of the 5 choices).

alter table public.profiles
  alter column font set default 'lora';

update public.profiles
set font = 'lora'
where font = 'georgia';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta_display_name text;
  meta_language text;
  meta_theme text;
  meta_font text;
  fallback_name text;
begin
  fallback_name := split_part(coalesce(new.email, ''), '@', 1);
  meta_display_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');

  meta_language := lower(trim(coalesce(new.raw_user_meta_data ->> 'preferred_language', 'tr')));
  if meta_language not in ('tr', 'en') then
    meta_language := 'tr';
  end if;

  meta_theme := lower(trim(coalesce(new.raw_user_meta_data ->> 'theme', 'system')));
  if meta_theme not in ('light', 'dark', 'system') then
    meta_theme := 'system';
  end if;

  meta_font := lower(trim(coalesce(new.raw_user_meta_data ->> 'font', 'lora')));
  if meta_font not in ('georgia', 'lora', 'inter', 'open_sans', 'arial') then
    meta_font := 'lora';
  end if;

  insert into public.profiles (id, display_name, preferred_language, theme, font, role)
  values (
    new.id,
    coalesce(meta_display_name, fallback_name),
    meta_language,
    meta_theme,
    meta_font,
    'member'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
