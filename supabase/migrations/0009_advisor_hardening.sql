-- Advisor hardening:
-- 1. Revoke direct RPC execute on trigger function handle_new_user() from public/anon/authenticated.
-- 2. Add covering indexes for nullable foreign keys referencing recipes(id).

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create index if not exists recipes_source_recipe_id_idx
  on public.recipes (source_recipe_id)
  where source_recipe_id is not null;

create index if not exists planned_meals_recipe_id_idx
  on public.planned_meals (recipe_id)
  where recipe_id is not null;

create index if not exists grocery_items_source_recipe_id_idx
  on public.grocery_items (source_recipe_id)
  where source_recipe_id is not null;
