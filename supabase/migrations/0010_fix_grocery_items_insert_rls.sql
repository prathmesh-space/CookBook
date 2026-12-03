-- Fix column shadowing in grocery_items INSERT RLS policy:
-- Unqualified `source_recipe_id` inside `from public.recipes r` resolved to
-- `r.source_recipe_id` instead of `grocery_items.source_recipe_id`, rejecting
-- every grocery item linked to a recipe.

drop policy if exists "Users can insert own grocery items" on public.grocery_items;
create policy "Users can insert own grocery items"
  on public.grocery_items for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      source_recipe_id is null
      or exists (
        select 1 from public.recipes r
        where r.id = grocery_items.source_recipe_id
          and (r.is_public = true or r.owner_id = (select auth.uid()))
      )
    )
  );
