-- Aggregate distinct Catalog filter facets on the server across all public
-- recipes so PostgREST's default 1000-row limit never truncates cuisines/tags.
create or replace function public.get_public_catalog_facets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'cuisines', coalesce((
      select jsonb_agg(val order by val)
      from (
        select distinct btrim(item) as val
        from public.recipes, unnest(cuisines) as item
        where is_public = true
          and btrim(item) <> ''
      ) c
    ), '[]'::jsonb),
    'diet_tags', coalesce((
      select jsonb_agg(val order by val)
      from (
        select distinct btrim(item) as val
        from public.recipes, unnest(diet_tags) as item
        where is_public = true
          and btrim(item) <> ''
      ) d
    ), '[]'::jsonb),
    'intolerances', coalesce((
      select jsonb_agg(val order by val)
      from (
        select distinct btrim(item) as val
        from public.recipes, unnest(intolerances) as item
        where is_public = true
          and btrim(item) <> ''
      ) i
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_public_catalog_facets() from public;
grant execute on function public.get_public_catalog_facets() to anon, authenticated, service_role;
