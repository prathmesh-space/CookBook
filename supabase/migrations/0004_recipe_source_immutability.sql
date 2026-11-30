-- Enforce immutability of ownership and recipe source across direct table updates
-- so a saved_copy cannot bypass RLS by changing source to 'custom' or 'ai' when publishing.

create or replace function public.recipes_guard_immutable_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source is distinct from old.source then
    raise exception 'recipe source cannot be changed' using errcode = '42501';
  end if;

  if new.owner_id is distinct from old.owner_id then
    raise exception 'recipe owner_id cannot be changed' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_recipes_immutable_fields on public.recipes;
create trigger guard_recipes_immutable_fields
  before update on public.recipes
  for each row
  execute function public.recipes_guard_immutable_fields();
