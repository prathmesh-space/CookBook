-- Privacy-safe batch lookup for public creator summaries (username, display_name, avatar_url)
-- without exposing private profile fields (such as dietary_preferences) via broad SELECT RLS.
create or replace function public.get_public_profile_summaries(p_user_ids uuid[])
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.username,
    p.display_name,
    p.avatar_url
  from public.profiles p
  where p.id = any(p_user_ids)
  limit 200;
$$;

revoke all on function public.get_public_profile_summaries(uuid[]) from public;
grant execute on function public.get_public_profile_summaries(uuid[]) to anon, authenticated;
