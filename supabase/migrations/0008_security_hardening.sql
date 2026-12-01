-- Security hardening migration:
-- 1. Enforce one saved_copy per (owner_id, source_recipe_id) at the DB layer.
-- 2. Enforce uniqueness on unchecked measured/unmeasured grocery items per user
--    and provide an atomic RPC to merge grocery drafts without lost updates.

create unique index if not exists recipes_saved_copy_unique_idx
  on public.recipes (owner_id, source_recipe_id)
  where source = 'saved_copy' and source_recipe_id is not null;

create unique index if not exists grocery_items_unchecked_measured_key_idx
  on public.grocery_items (
    user_id,
    lower(regexp_replace(btrim(name), '\s+', ' ', 'g')),
    lower(btrim(unit))
  )
  where checked = false and amount is not null;

create unique index if not exists grocery_items_unchecked_unmeasured_key_idx
  on public.grocery_items (
    user_id,
    lower(regexp_replace(btrim(name), '\s+', ' ', 'g')),
    lower(btrim(unit))
  )
  where checked = false and amount is null;

create or replace function public.merge_grocery_item_drafts(p_drafts jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_draft jsonb;
  v_name text;
  v_unit text;
  v_norm_name text;
  v_norm_unit text;
  v_amount numeric(10,2);
  v_source_recipe_id uuid;
  v_source_date_range text;
  v_existing public.grocery_items%rowtype;
  v_next_recipe_id uuid;
  v_next_date_range text;
  v_added integer := 0;
  v_updated integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_drafts is null or jsonb_typeof(p_drafts) <> 'array' then
    return jsonb_build_object('addedCount', 0, 'updatedCount', 0);
  end if;

  -- Serialize concurrent grocery list merges per user within the transaction.
  perform pg_advisory_xact_lock(hashtext('grocery_items:' || v_user_id::text));

  for v_draft in select value from jsonb_array_elements(p_drafts)
  loop
    v_name := regexp_replace(btrim(coalesce(v_draft->>'name', '')), '\s+', ' ', 'g');
    if v_name = '' then
      continue;
    end if;

    v_unit := lower(btrim(coalesce(v_draft->>'unit', '')));
    v_norm_name := lower(v_name);
    v_norm_unit := v_unit;
    v_amount := case
      when v_draft->'amount' is null or jsonb_typeof(v_draft->'amount') = 'null' then null
      else round((v_draft->>'amount')::numeric, 2)
    end;
    v_source_recipe_id := nullif(v_draft->>'sourceRecipeId', '')::uuid;
    v_source_date_range := nullif(v_draft->>'sourceDateRange', '');

    if v_amount is null then
      select *
      into v_existing
      from public.grocery_items
      where user_id = v_user_id
        and checked = false
        and amount is null
        and lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = v_norm_name
        and lower(btrim(unit)) = v_norm_unit
      limit 1
      for update;

      if found then
        continue;
      end if;

      insert into public.grocery_items (
        user_id,
        name,
        amount,
        unit,
        checked,
        source_recipe_id,
        source_date_range
      )
      values (
        v_user_id,
        v_name,
        null,
        v_unit,
        false,
        v_source_recipe_id,
        v_source_date_range
      );
      v_added := v_added + 1;
      continue;
    end if;

    if v_amount <= 0 then
      continue;
    end if;

    select *
    into v_existing
    from public.grocery_items
    where user_id = v_user_id
      and checked = false
      and amount is not null
      and lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = v_norm_name
      and lower(btrim(unit)) = v_norm_unit
    limit 1
    for update;

    if found then
      v_next_recipe_id := case
        when v_existing.source_recipe_id is not null
          and v_source_recipe_id is not null
          and v_existing.source_recipe_id = v_source_recipe_id
        then v_existing.source_recipe_id
        else null
      end;
      v_next_date_range := coalesce(v_source_date_range, v_existing.source_date_range);

      update public.grocery_items
      set amount = round(v_existing.amount + v_amount, 2),
          source_recipe_id = v_next_recipe_id,
          source_date_range = v_next_date_range
      where id = v_existing.id
        and user_id = v_user_id
        and checked = false;

      v_updated := v_updated + 1;
    else
      insert into public.grocery_items (
        user_id,
        name,
        amount,
        unit,
        checked,
        source_recipe_id,
        source_date_range
      )
      values (
        v_user_id,
        v_name,
        v_amount,
        v_unit,
        false,
        v_source_recipe_id,
        v_source_date_range
      );
      v_added := v_added + 1;
    end if;
  end loop;

  return jsonb_build_object('addedCount', v_added, 'updatedCount', v_updated);
end;
$$;
