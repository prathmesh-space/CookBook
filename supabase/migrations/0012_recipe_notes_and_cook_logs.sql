-- Private Kitchen Notes and timestamped "Cooked It!" Cook Logs.
-- Strictly owner-only via auth.uid() = user_id RLS, even when a recipe is public.

create table if not exists public.recipe_notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

drop trigger if exists set_recipe_notes_updated_at on public.recipe_notes;
create trigger set_recipe_notes_updated_at
  before update on public.recipe_notes
  for each row
  execute function public.set_updated_at();

alter table public.recipe_notes enable row level security;

drop policy if exists "Users can view own recipe notes" on public.recipe_notes;
create policy "Users can view own recipe notes"
  on public.recipe_notes for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own recipe notes" on public.recipe_notes;
create policy "Users can insert own recipe notes"
  on public.recipe_notes for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.recipes r
      where r.id = recipe_notes.recipe_id
        and (r.is_public = true or r.owner_id = (select auth.uid()))
    )
  );

drop policy if exists "Users can update own recipe notes" on public.recipe_notes;
create policy "Users can update own recipe notes"
  on public.recipe_notes for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own recipe notes" on public.recipe_notes;
create policy "Users can delete own recipe notes"
  on public.recipe_notes for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.cook_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  cooked_at timestamptz not null default now(),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cook_logs_user_recipe_cooked_idx
  on public.cook_logs (user_id, recipe_id, cooked_at desc, created_at desc);

drop trigger if exists set_cook_logs_updated_at on public.cook_logs;
create trigger set_cook_logs_updated_at
  before update on public.cook_logs
  for each row
  execute function public.set_updated_at();

alter table public.cook_logs enable row level security;

drop policy if exists "Users can view own cook logs" on public.cook_logs;
create policy "Users can view own cook logs"
  on public.cook_logs for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own cook logs" on public.cook_logs;
create policy "Users can insert own cook logs"
  on public.cook_logs for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.recipes r
      where r.id = cook_logs.recipe_id
        and (r.is_public = true or r.owner_id = (select auth.uid()))
    )
  );

drop policy if exists "Users can update own cook logs" on public.cook_logs;
create policy "Users can update own cook logs"
  on public.cook_logs for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own cook logs" on public.cook_logs;
create policy "Users can delete own cook logs"
  on public.cook_logs for delete
  to authenticated
  using ((select auth.uid()) = user_id);
