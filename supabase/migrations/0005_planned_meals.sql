-- Scheduled Meals: each row is a Meal on a local calendar date and Meal Slot,
-- storing an independent Recipe snapshot so upstream Recipe edits or deletions
-- never corrupt or wipe historical scheduled Meals (ADR-0004).

create table if not exists public.planned_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_date date not null,
  meal_slot text not null check (meal_slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id uuid references public.recipes (id) on delete set null,
  recipe_snapshot jsonb not null,
  servings_multiplier numeric(6,2) not null default 1 check (servings_multiplier >= 0.25 and servings_multiplier <= 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists planned_meals_user_date_idx
  on public.planned_meals (user_id, plan_date, meal_slot, created_at);

drop trigger if exists set_planned_meals_updated_at on public.planned_meals;
create trigger set_planned_meals_updated_at
  before update on public.planned_meals
  for each row
  execute function public.set_updated_at();

-- RLS: authenticated users can only access and manage their own scheduled Meals.
alter table public.planned_meals enable row level security;

drop policy if exists "Users can view own planned meals" on public.planned_meals;
create policy "Users can view own planned meals"
  on public.planned_meals for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own planned meals" on public.planned_meals;
create policy "Users can insert own planned meals"
  on public.planned_meals for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      recipe_id is null
      or exists (
        select 1 from public.recipes r
        where r.id = recipe_id
          and (r.is_public = true or r.owner_id = auth.uid())
      )
    )
  );

drop policy if exists "Users can update own planned meals" on public.planned_meals;
create policy "Users can update own planned meals"
  on public.planned_meals for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      recipe_id is null
      or exists (
        select 1 from public.recipes r
        where r.id = recipe_id
          and (r.is_public = true or r.owner_id = auth.uid())
      )
    )
  );

drop policy if exists "Users can delete own planned meals" on public.planned_meals;
create policy "Users can delete own planned meals"
  on public.planned_meals for delete
  to authenticated
  using (auth.uid() = user_id);
