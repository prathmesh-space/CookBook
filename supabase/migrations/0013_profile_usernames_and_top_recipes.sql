-- Add username, bio, and typed social_links to public.profiles,
-- backfill existing accounts, update handle_new_user() for signup vs OAuth,
-- create profile_top_recipes (max 3 public recipes), and expose a privacy-safe
-- get_public_profile(p_username) RPC.

alter table public.profiles
  add column if not exists username text,
  add column if not exists bio text,
  add column if not exists social_links jsonb not null default '{}'::jsonb;

alter table public.profiles
  drop constraint if exists profiles_username_format_check;
alter table public.profiles
  add constraint profiles_username_format_check
  check (
    username is null
    or (
      username = lower(username)
      and username ~ '^[a-z0-9][a-z0-9_-]{2,29}$'
    )
  );

alter table public.profiles
  drop constraint if exists profiles_username_reserved_check;
alter table public.profiles
  add constraint profiles_username_reserved_check
  check (
    username is null
    or lower(username) <> all (array[
      'admin', 'administrator', 'api', 'app', 'auth', 'ai-chef',
      'catalog', 'cookbook', 'edit', 'feed', 'grocery-list', 'health',
      'help', 'home', 'login', 'logout', 'me', 'moderator', 'new',
      'null', 'planner', 'profile', 'recipes', 'root', 'settings',
      'signup', 'staff', 'support', 'system', 'u', 'undefined',
      'user', 'users'
    ])
  );

alter table public.profiles
  drop constraint if exists profiles_bio_length_check;
alter table public.profiles
  add constraint profiles_bio_length_check
  check (bio is null or char_length(bio) <= 280);

create unique index if not exists profiles_username_lower_unique_idx
  on public.profiles (lower(username))
  where username is not null;

-- Backfill unique lowercase usernames for existing accounts
do $$
declare
  rec record;
  base_slug text;
  candidate text;
  suffix integer;
  reserved_list text[] := array[
    'admin', 'administrator', 'api', 'app', 'auth', 'ai-chef',
    'catalog', 'cookbook', 'edit', 'feed', 'grocery-list', 'health',
    'help', 'home', 'login', 'logout', 'me', 'moderator', 'new',
    'null', 'planner', 'profile', 'recipes', 'root', 'settings',
    'signup', 'staff', 'support', 'system', 'u', 'undefined',
    'user', 'users'
  ];
begin
  for rec in
    select p.id, p.display_name, u.email
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.username is null
    order by p.created_at asc, p.id asc
  loop
    base_slug := lower(
      coalesce(
        nullif(trim(rec.display_name), ''),
        nullif(split_part(coalesce(rec.email, ''), '@', 1), ''),
        'chef'
      )
    );
    base_slug := regexp_replace(base_slug, '[^a-z0-9_-]+', '-', 'g');
    base_slug := regexp_replace(base_slug, '^[-_]+|[-_]+$', '', 'g');

    if char_length(base_slug) < 3 then
      base_slug := base_slug || '_chef';
      base_slug := regexp_replace(base_slug, '^[-_]+', '', 'g');
    end if;

    base_slug := left(base_slug, 22);
    if base_slug = any (reserved_list) then
      base_slug := left('chef_' || base_slug, 22);
    end if;

    candidate := base_slug;
    suffix := 1;
    while exists (
      select 1 from public.profiles where lower(username) = lower(candidate)
    ) or candidate = any (reserved_list) loop
      suffix := suffix + 1;
      candidate := left(base_slug, 22) || '_' || suffix::text;
    end loop;

    update public.profiles
    set username = candidate
    where id = rec.id;
  end loop;
end
$$;

-- Update handle_new_user() to store signup username if provided, or NULL for OAuth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  resolved_name text;
  resolved_avatar text;
  resolved_username text;
begin
  resolved_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Chef'
  );

  resolved_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  resolved_username := nullif(lower(trim(coalesce(new.raw_user_meta_data ->> 'username', ''))), '');
  if resolved_username is not null and resolved_username !~ '^[a-z0-9_-]{3,30}$' then
    resolved_username := null;
  end if;

  insert into public.profiles (id, display_name, avatar_url, username)
  values (new.id, resolved_name, resolved_avatar, resolved_username)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Top 3 public favorite recipes per profile
create table if not exists public.profile_top_recipes (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  position smallint not null check (position between 1 and 3),
  created_at timestamptz not null default now(),
  primary key (profile_id, position),
  unique (profile_id, recipe_id)
);

alter table public.profile_top_recipes enable row level security;

drop policy if exists "Anyone can read public Top 3 recipes" on public.profile_top_recipes;
create policy "Anyone can read public Top 3 recipes"
  on public.profile_top_recipes
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.is_public = true
    )
  );

drop policy if exists "Users can insert their own public Top 3 recipes" on public.profile_top_recipes;
create policy "Users can insert their own public Top 3 recipes"
  on public.profile_top_recipes
  for insert
  to authenticated
  with check (
    (select auth.uid()) = profile_id
    and exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.is_public = true
    )
  );

drop policy if exists "Users can update their own public Top 3 recipes" on public.profile_top_recipes;
create policy "Users can update their own public Top 3 recipes"
  on public.profile_top_recipes
  for update
  to authenticated
  using ((select auth.uid()) = profile_id)
  with check (
    (select auth.uid()) = profile_id
    and exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.is_public = true
    )
  );

drop policy if exists "Users can delete their own Top 3 recipes" on public.profile_top_recipes;
create policy "Users can delete their own Top 3 recipes"
  on public.profile_top_recipes
  for delete
  to authenticated
  using ((select auth.uid()) = profile_id);

-- Privacy-safe public profile lookup (never exposes email or dietary_preferences)
create or replace function public.get_public_profile(p_username text)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  bio text,
  social_links jsonb
)
language sql
security definer
set search_path = ''
as $$
  select
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    p.bio,
    p.social_links
  from public.profiles p
  where p.username is not null
    and lower(p.username) = lower(trim(p_username))
  limit 1;
$$;

revoke all on function public.get_public_profile(text) from public;
grant execute on function public.get_public_profile(text) to anon, authenticated;
