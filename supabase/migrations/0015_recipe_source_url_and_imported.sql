-- Support source = 'imported' (private-only, matching saved_copy) and source_url on public.recipes.

alter table public.recipes
  add column if not exists source_url text;

alter table public.recipes
  drop constraint if exists recipes_source_check;

alter table public.recipes
  add constraint recipes_source_check
  check (source in ('curated', 'custom', 'ai', 'saved_copy', 'imported'));

drop policy if exists "Users can insert their own recipes" on public.recipes;
create policy "Users can insert their own recipes"
  on public.recipes
  for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
    and source <> 'curated'
    and (source not in ('saved_copy', 'imported') or is_public = false)
  );

drop policy if exists "Users can update their own recipes" on public.recipes;
create policy "Users can update their own recipes"
  on public.recipes
  for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and source <> 'curated'
    and (source not in ('saved_copy', 'imported') or is_public = false)
  );
