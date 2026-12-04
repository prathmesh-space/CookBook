-- Public recipe likes (recipe_likes), flat moderated comments (recipe_comments),
-- and updated get_public_profile(p_username) RPC with live total_likes_received.

create table if not exists public.recipe_likes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

create index if not exists recipe_likes_recipe_created_idx
  on public.recipe_likes (recipe_id, created_at desc);

alter table public.recipe_likes enable row level security;

drop policy if exists "Anyone can read likes on public recipes" on public.recipe_likes;
create policy "Anyone can read likes on public recipes"
  on public.recipe_likes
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

drop policy if exists "Authenticated users can like public recipes" on public.recipe_likes;
create policy "Authenticated users can like public recipes"
  on public.recipe_likes
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.is_public = true
    )
  );

drop policy if exists "Users can unlike their own likes" on public.recipe_likes;
create policy "Users can unlike their own likes"
  on public.recipe_likes
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.recipe_comments (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (
    char_length(trim(body)) >= 1
    and char_length(body) <= 500
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recipe_comments_recipe_created_idx
  on public.recipe_comments (recipe_id, created_at asc, id asc);

drop trigger if exists set_recipe_comments_updated_at on public.recipe_comments;
create trigger set_recipe_comments_updated_at
  before update on public.recipe_comments
  for each row
  execute function public.set_updated_at();

alter table public.recipe_comments enable row level security;

drop policy if exists "Anyone can read comments on public recipes" on public.recipe_comments;
create policy "Anyone can read comments on public recipes"
  on public.recipe_comments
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

drop policy if exists "Users with a username can comment on public recipes" on public.recipe_comments;
create policy "Users with a username can comment on public recipes"
  on public.recipe_comments
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.is_public = true
    )
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.username is not null
    )
  );

drop policy if exists "Comment authors can update their own comments on public recipes" on public.recipe_comments;
create policy "Comment authors can update their own comments on public recipes"
  on public.recipe_comments
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.is_public = true
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.is_public = true
    )
  );

drop policy if exists "Comment authors or recipe owners can delete comments" on public.recipe_comments;
create policy "Comment authors or recipe owners can delete comments"
  on public.recipe_comments
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1
      from public.recipes r
      where r.id = recipe_id
        and r.owner_id = (select auth.uid())
    )
  );

-- Update get_public_profile(p_username) to include live total_likes_received
-- across the creator's public recipes.
drop function if exists public.get_public_profile(text);
create function public.get_public_profile(p_username text)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  bio text,
  social_links jsonb,
  total_likes_received bigint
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
    p.social_links,
    coalesce((
      select count(*)::bigint
      from public.recipe_likes rl
      join public.recipes r on r.id = rl.recipe_id
      where r.owner_id = p.id
        and r.is_public = true
    ), 0::bigint) as total_likes_received
  from public.profiles p
  where p.username is not null
    and lower(p.username) = lower(trim(p_username))
  limit 1;
$$;

revoke all on function public.get_public_profile(text) from public;
grant execute on function public.get_public_profile(text) to anon, authenticated;
