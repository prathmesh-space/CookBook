-- Atomic Top 3 Public Profile recipe pin RPCs with per-user transactional advisory locks.
-- Serializes concurrent pin, unpin, and profile topRecipeIds updates so parallel writes
-- never drop pins or leave profile_top_recipes in an inconsistent state.

create or replace function public.set_profile_top_recipes(p_recipe_ids uuid[])
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_deduped uuid[] := '{}';
  v_recipe_id uuid;
  v_valid_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('profile_top_recipes:' || v_user_id::text));

  if p_recipe_ids is not null then
    foreach v_recipe_id in array p_recipe_ids loop
      if v_recipe_id is not null and not (v_recipe_id = any(v_deduped)) then
        v_deduped := array_append(v_deduped, v_recipe_id);
      end if;
    end loop;
  end if;

  if coalesce(array_length(v_deduped, 1), 0) > 3 then
    raise exception 'You can pin at most 3 favorite recipes.' using errcode = '22023';
  end if;

  if coalesce(array_length(v_deduped, 1), 0) > 0 then
    select count(distinct r.id)
    into v_valid_count
    from public.recipes r
    where r.id = any(v_deduped)
      and r.is_public = true;

    if v_valid_count <> array_length(v_deduped, 1) then
      raise exception 'Top 3 favorites can only include public recipes.' using errcode = '22023';
    end if;
  end if;

  delete from public.profile_top_recipes
  where profile_id = v_user_id;

  if coalesce(array_length(v_deduped, 1), 0) > 0 then
    insert into public.profile_top_recipes (profile_id, recipe_id, position)
    select v_user_id, t.recipe_id, t.pos::smallint
    from unnest(v_deduped) with ordinality as t(recipe_id, pos);
  end if;

  return v_deduped;
end;
$$;

create or replace function public.pin_profile_top_recipe(p_recipe_id uuid)
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_current uuid[] := '{}';
  v_next uuid[] := '{}';
  v_is_valid boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('profile_top_recipes:' || v_user_id::text));

  if p_recipe_id is null then
    raise exception 'Recipe ID is required.' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.recipes r
    where r.id = p_recipe_id
      and r.is_public = true
  )
  into v_is_valid;

  if not v_is_valid then
    raise exception 'Only public recipes can be pinned to Top 3.' using errcode = '22023';
  end if;

  select coalesce(array_agg(ptr.recipe_id order by ptr.position asc), '{}')
  into v_current
  from public.profile_top_recipes ptr
  join public.recipes r on r.id = ptr.recipe_id
  where ptr.profile_id = v_user_id
    and r.is_public = true;

  if p_recipe_id = any(v_current) then
    v_next := v_current;
  elsif coalesce(array_length(v_current, 1), 0) >= 3 then
    raise exception 'You can pin at most 3 favorite recipes.' using errcode = '22023';
  else
    v_next := array_append(v_current, p_recipe_id);
  end if;

  delete from public.profile_top_recipes
  where profile_id = v_user_id;

  if coalesce(array_length(v_next, 1), 0) > 0 then
    insert into public.profile_top_recipes (profile_id, recipe_id, position)
    select v_user_id, t.recipe_id, t.pos::smallint
    from unnest(v_next) with ordinality as t(recipe_id, pos);
  end if;

  return v_next;
end;
$$;

create or replace function public.unpin_profile_top_recipe(p_recipe_id uuid)
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_next uuid[] := '{}';
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('profile_top_recipes:' || v_user_id::text));

  if p_recipe_id is null then
    raise exception 'Recipe ID is required.' using errcode = '22023';
  end if;

  select coalesce(array_agg(ptr.recipe_id order by ptr.position asc), '{}')
  into v_next
  from public.profile_top_recipes ptr
  join public.recipes r on r.id = ptr.recipe_id
  where ptr.profile_id = v_user_id
    and r.is_public = true
    and ptr.recipe_id <> p_recipe_id;

  delete from public.profile_top_recipes
  where profile_id = v_user_id;

  if coalesce(array_length(v_next, 1), 0) > 0 then
    insert into public.profile_top_recipes (profile_id, recipe_id, position)
    select v_user_id, t.recipe_id, t.pos::smallint
    from unnest(v_next) with ordinality as t(recipe_id, pos);
  end if;

  return v_next;
end;
$$;

revoke all on function public.set_profile_top_recipes(uuid[]) from public;
grant execute on function public.set_profile_top_recipes(uuid[]) to authenticated;

revoke all on function public.pin_profile_top_recipe(uuid) from public;
grant execute on function public.pin_profile_top_recipe(uuid) to authenticated;

revoke all on function public.unpin_profile_top_recipe(uuid) from public;
grant execute on function public.unpin_profile_top_recipe(uuid) to authenticated;
