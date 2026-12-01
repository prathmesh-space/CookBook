-- Grocery List items: per-user checkable shopping checklist aggregated from
-- scheduled Meals or individual Recipes, alongside manually added pantry items.

create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  amount numeric(10,2) check (amount is null or amount > 0),
  unit text not null default '',
  checked boolean not null default false,
  source_recipe_id uuid references public.recipes (id) on delete set null,
  source_date_range text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists grocery_items_user_checked_created_idx
  on public.grocery_items (user_id, checked, created_at);

drop trigger if exists set_grocery_items_updated_at on public.grocery_items;
create trigger set_grocery_items_updated_at
  before update on public.grocery_items
  for each row
  execute function public.set_updated_at();

-- RLS: authenticated users can only access and manage their own Grocery List items.
alter table public.grocery_items enable row level security;

drop policy if exists "Users can view own grocery items" on public.grocery_items;
create policy "Users can view own grocery items"
  on public.grocery_items for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own grocery items" on public.grocery_items;
create policy "Users can insert own grocery items"
  on public.grocery_items for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      source_recipe_id is null
      or exists (
        select 1 from public.recipes r
        where r.id = source_recipe_id
          and (r.is_public = true or r.owner_id = auth.uid())
      )
    )
  );

drop policy if exists "Users can update own grocery items" on public.grocery_items;
create policy "Users can update own grocery items"
  on public.grocery_items for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own grocery items" on public.grocery_items;
create policy "Users can delete own grocery items"
  on public.grocery_items for delete
  to authenticated
  using (auth.uid() = user_id);
