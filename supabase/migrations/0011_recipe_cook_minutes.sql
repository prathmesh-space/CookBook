-- Add nullable cook_minutes (0..1440) alongside prep_minutes on public.recipes
alter table public.recipes
  add column if not exists cook_minutes integer
  check (cook_minutes is null or (cook_minutes >= 0 and cook_minutes <= 1440));
