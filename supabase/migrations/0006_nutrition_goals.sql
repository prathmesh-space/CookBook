-- Nutrition Goals: per-user daily nutritional targets for calories, protein,
-- carbohydrates, fat, and sugar (each non-negative, including zero).

create table if not exists public.nutrition_goals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  calories numeric(8,1) not null default 0 check (calories >= 0 and calories <= 50000),
  protein_g numeric(8,1) not null default 0 check (protein_g >= 0 and protein_g <= 50000),
  carbs_g numeric(8,1) not null default 0 check (carbs_g >= 0 and carbs_g <= 50000),
  fat_g numeric(8,1) not null default 0 check (fat_g >= 0 and fat_g <= 50000),
  sugar_g numeric(8,1) not null default 0 check (sugar_g >= 0 and sugar_g <= 50000),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_nutrition_goals_updated_at on public.nutrition_goals;
create trigger set_nutrition_goals_updated_at
  before update on public.nutrition_goals
  for each row
  execute function public.set_updated_at();

-- RLS: authenticated users can only access and manage their own Nutrition Goals.
alter table public.nutrition_goals enable row level security;

drop policy if exists "Users can view own nutrition goals" on public.nutrition_goals;
create policy "Users can view own nutrition goals"
  on public.nutrition_goals for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own nutrition goals" on public.nutrition_goals;
create policy "Users can insert own nutrition goals"
  on public.nutrition_goals for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own nutrition goals" on public.nutrition_goals;
create policy "Users can update own nutrition goals"
  on public.nutrition_goals for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own nutrition goals" on public.nutrition_goals;
create policy "Users can delete own nutrition goals"
  on public.nutrition_goals for delete
  to authenticated
  using (auth.uid() = user_id);
