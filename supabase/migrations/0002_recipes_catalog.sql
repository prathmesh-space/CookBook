-- Unified recipes table supporting curated Catalog entries, community Published Recipes,
-- and private Cookbook entries, with search/filter indexes, RLS policies, and curated seed rows.

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  source text not null check (source in ('curated', 'custom', 'ai', 'saved_copy')),
  is_public boolean not null default false,
  source_recipe_id uuid references public.recipes (id) on delete set null,
  author_name text,
  title text not null,
  summary text not null default '',
  cuisines text[] not null default '{}',
  meal_slots text[] not null default '{}',
  diet_tags text[] not null default '{}',
  intolerances text[] not null default '{}',
  servings integer not null default 1 check (servings >= 1),
  prep_minutes integer check (prep_minutes is null or prep_minutes >= 0),
  image_url text,
  ingredients jsonb not null default '[]'::jsonb,
  instructions jsonb not null default '[]'::jsonb,
  nutrition_per_serving jsonb,
  ai_metadata jsonb,
  is_favorite boolean not null default false,
  search_text text not null default '',
  search_vector tsvector not null default ''::tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recipes_owner_curated_check check (
    (source = 'curated' and owner_id is null) or
    (source <> 'curated' and owner_id is not null)
  )
);

create index if not exists recipes_public_created_idx
  on public.recipes (is_public, created_at desc, id asc)
  where is_public = true;

create index if not exists recipes_owner_updated_idx
  on public.recipes (owner_id, updated_at desc)
  where owner_id is not null;

create index if not exists recipes_cuisines_gin_idx
  on public.recipes using gin (cuisines);

create index if not exists recipes_meal_slots_gin_idx
  on public.recipes using gin (meal_slots);

create index if not exists recipes_diet_tags_gin_idx
  on public.recipes using gin (diet_tags);

create index if not exists recipes_intolerances_gin_idx
  on public.recipes using gin (intolerances);

create index if not exists recipes_search_vector_gin_idx
  on public.recipes using gin (search_vector);

create or replace function public.recipes_sync_search_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ingredient_names text;
  combined_text text;
begin
  select pg_catalog.string_agg(elem ->> 'name', ' ')
  into ingredient_names
  from pg_catalog.jsonb_array_elements(coalesce(new.ingredients, '[]'::jsonb)) as elem;

  combined_text := pg_catalog.concat_ws(
    ' ',
    new.title,
    new.summary,
    coalesce(new.author_name, ''),
    pg_catalog.array_to_string(coalesce(new.cuisines, '{}'), ' '),
    pg_catalog.array_to_string(coalesce(new.diet_tags, '{}'), ' '),
    coalesce(ingredient_names, '')
  );

  new.search_text := pg_catalog.lower(combined_text);
  new.search_vector := pg_catalog.to_tsvector('english', combined_text);
  return new;
end;
$$;

drop trigger if exists sync_recipes_search_fields on public.recipes;
create trigger sync_recipes_search_fields
  before insert or update on public.recipes
  for each row
  execute function public.recipes_sync_search_fields();

drop trigger if exists set_recipes_updated_at on public.recipes;
create trigger set_recipes_updated_at
  before update on public.recipes
  for each row
  execute function public.set_updated_at();

alter table public.recipes enable row level security;

drop policy if exists "Public recipes are viewable by everyone" on public.recipes;
create policy "Public recipes are viewable by everyone"
  on public.recipes
  for select
  to anon, authenticated
  using (is_public = true);

drop policy if exists "Users can read their own recipes" on public.recipes;
create policy "Users can read their own recipes"
  on public.recipes
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Users can insert their own recipes" on public.recipes;
create policy "Users can insert their own recipes"
  on public.recipes
  for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
    and source <> 'curated'
    and (source <> 'saved_copy' or is_public = false)
  );

drop policy if exists "Users can update their own recipes" on public.recipes;
create policy "Users can update their own recipes"
  on public.recipes
  for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and source <> 'curated'
    and (source <> 'saved_copy' or is_public = false)
  );

drop policy if exists "Users can delete their own recipes" on public.recipes;
create policy "Users can delete their own recipes"
  on public.recipes
  for delete
  to authenticated
  using ((select auth.uid()) = owner_id);

insert into public.recipes (
  id,
  owner_id,
  source,
  is_public,
  author_name,
  title,
  summary,
  cuisines,
  meal_slots,
  diet_tags,
  intolerances,
  servings,
  prep_minutes,
  image_url,
  ingredients,
  instructions,
  nutrition_per_serving,
  created_at,
  updated_at
)
values
  (
    '10000000-0000-4000-8000-000000000001'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Berry Overnight Oats',
    'Chilled rolled oats steeped with chia seeds, yogurt, and mixed berries for quick weekday breakfasts.',
    array['American']::text[],
    array['breakfast']::text[],
    array['vegetarian']::text[],
    array['dairy']::text[],
    2,
    10,
    '/images/recipes/berry-overnight-oats.svg',
    '[{"name":"rolled oats","amount":1,"unit":"cup"},{"name":"mixed berries","amount":1,"unit":"cup"},{"name":"plain yogurt","amount":0.75,"unit":"cup"},{"name":"chia seeds","amount":2,"unit":"tbsp"},{"name":"maple syrup","amount":1,"unit":"tbsp"}]'::jsonb,
    '[{"stepNumber":1,"text":"Whisk rolled oats, plain yogurt, chia seeds, and maple syrup in two sealable jars."},{"stepNumber":2,"text":"Fold in half of the mixed berries and stir until evenly combined."},{"stepNumber":3,"text":"Chill overnight for at least 6 hours and top with the remaining berries before serving."}]'::jsonb,
    '{"calories":290,"proteinG":12,"carbsG":46,"fatG":6,"sugarG":10,"source":"estimated"}'::jsonb,
    '2026-11-15T00:00:00.000Z'::timestamptz,
    '2026-11-15T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000002'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Mediterranean Chickpea Herb Bowl',
    'Warm spiced chickpeas over crisp greens, cucumber, and lemon-tahini dressing.',
    array['Mediterranean']::text[],
    array['lunch']::text[],
    array['vegan', 'vegetarian', 'gluten-free', 'dairy-free']::text[],
    array['sesame']::text[],
    2,
    20,
    '/images/recipes/chickpea-herb-bowl.svg',
    '[{"name":"cooked chickpeas","amount":2,"unit":"cups"},{"name":"cucumber","amount":1,"unit":"whole"},{"name":"tahini","amount":2,"unit":"tbsp"},{"name":"lemon juice","amount":2,"unit":"tbsp"},{"name":"baby spinach","amount":2,"unit":"cups"}]'::jsonb,
    '[{"stepNumber":1,"text":"Warm cooked chickpeas in a skillet with olive oil, cumin, and a pinch of salt for 5 minutes."},{"stepNumber":2,"text":"Whisk tahini, lemon juice, and 2 tablespoons warm water until smooth."},{"stepNumber":3,"text":"Arrange baby spinach, diced cucumber, and warm chickpeas in bowls, then drizzle with dressing."}]'::jsonb,
    '{"calories":410,"proteinG":16,"carbsG":48,"fatG":17,"sugarG":6,"source":"estimated"}'::jsonb,
    '2026-11-14T00:00:00.000Z'::timestamptz,
    '2026-11-14T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000003'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Lemon Herb Roasted Salmon & Broccoli',
    'Sheet-pan salmon fillets roasted alongside charred broccoli florets and bright citrus.',
    array['Nordic']::text[],
    array['dinner']::text[],
    array['gluten-free', 'dairy-free', 'high-protein', 'low-carb', 'pescatarian']::text[],
    array['seafood']::text[],
    2,
    25,
    '/images/recipes/roasted-salmon-greens.svg',
    '[{"name":"salmon fillets","amount":2,"unit":"pieces"},{"name":"broccoli florets","amount":3,"unit":"cups"},{"name":"lemon","amount":1,"unit":"whole"},{"name":"olive oil","amount":1.5,"unit":"tbsp"},{"name":"garlic cloves","amount":2,"unit":"cloves"}]'::jsonb,
    '[{"stepNumber":1,"text":"Heat oven to 200C and toss broccoli florets with olive oil and minced garlic on a sheet pan."},{"stepNumber":2,"text":"Nestle salmon fillets beside the broccoli and top with lemon slices and dried dill."},{"stepNumber":3,"text":"Roast for 14 minutes until salmon flakes easily and broccoli edges crisp."}]'::jsonb,
    '{"calories":460,"proteinG":38,"carbsG":12,"fatG":28,"sugarG":3,"source":"estimated"}'::jsonb,
    '2026-11-13T00:00:00.000Z'::timestamptz,
    '2026-11-13T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000004'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Avocado & Poached Egg Sourdough Toast',
    'Crisp toasted sourdough layered with smashed lemon avocado, soft poached eggs, and chili flakes.',
    array['American']::text[],
    array['breakfast', 'lunch']::text[],
    array['vegetarian', 'dairy-free']::text[],
    array['egg', 'gluten', 'wheat']::text[],
    2,
    15,
    '/images/recipes/avocado-egg-toast.svg',
    '[{"name":"sourdough bread","amount":2,"unit":"slices"},{"name":"ripe avocado","amount":1,"unit":"whole"},{"name":"eggs","amount":2,"unit":"whole"},{"name":"lemon juice","amount":1,"unit":"tbsp"},{"name":"red pepper flakes","amount":0.5,"unit":"tsp"}]'::jsonb,
    '[{"stepNumber":1,"text":"Toast sourdough slices until golden and crisp."},{"stepNumber":2,"text":"Mash avocado with lemon juice and flaky salt, then simmer water gently to poach the eggs for 3 minutes."},{"stepNumber":3,"text":"Spread avocado over warm toast, top with poached eggs, and finish with red pepper flakes."}]'::jsonb,
    '{"calories":365,"proteinG":14,"carbsG":30,"fatG":21,"sugarG":2,"source":"estimated"}'::jsonb,
    '2026-11-12T00:00:00.000Z'::timestamptz,
    '2026-11-12T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000005'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Crispy Tofu & Ginger Sesame Stir-Fry',
    'Golden pan-seared tofu tossed with snap peas, bell pepper, and savory ginger-tamari glaze.',
    array['Asian']::text[],
    array['dinner', 'lunch']::text[],
    array['vegan', 'vegetarian', 'dairy-free', 'high-protein']::text[],
    array['soy', 'sesame']::text[],
    3,
    25,
    '/images/recipes/tofu-ginger-stirfry.svg',
    '[{"name":"extra-firm tofu","amount":400,"unit":"g"},{"name":"sugar snap peas","amount":2,"unit":"cups"},{"name":"red bell pepper","amount":1,"unit":"whole"},{"name":"tamari soy sauce","amount":3,"unit":"tbsp"},{"name":"toasted sesame oil","amount":1,"unit":"tbsp"},{"name":"fresh ginger","amount":1,"unit":"tbsp"}]'::jsonb,
    '[{"stepNumber":1,"text":"Press and cube extra-firm tofu, then sear in a hot skillet until golden on all sides."},{"stepNumber":2,"text":"Stir-fry snap peas, sliced bell pepper, and grated ginger for 4 minutes until crisp-tender."},{"stepNumber":3,"text":"Return tofu to the pan, toss with tamari and toasted sesame oil, and serve hot."}]'::jsonb,
    '{"calories":320,"proteinG":21,"carbsG":18,"fatG":18,"sugarG":6,"source":"estimated"}'::jsonb,
    '2026-11-11T00:00:00.000Z'::timestamptz,
    '2026-11-11T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000006'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Black Bean & Sweet Potato Taco Skillet',
    'One-pan smoky roasted sweet potatoes simmered with black beans, sweet corn, and fresh lime.',
    array['Mexican']::text[],
    array['dinner']::text[],
    array['vegan', 'vegetarian', 'gluten-free', 'dairy-free']::text[],
    '{}'::text[],
    4,
    30,
    '/images/recipes/black-bean-taco-skillet.svg',
    '[{"name":"sweet potato","amount":2,"unit":"whole"},{"name":"black beans","amount":2,"unit":"cups"},{"name":"corn kernels","amount":1,"unit":"cup"},{"name":"ground cumin","amount":1.5,"unit":"tsp"},{"name":"lime","amount":1,"unit":"whole"}]'::jsonb,
    '[{"stepNumber":1,"text":"Saute diced sweet potato in olive oil with cumin and smoked paprika for 12 minutes until tender."},{"stepNumber":2,"text":"Stir in black beans, corn kernels, and a splash of water; simmer 5 minutes."},{"stepNumber":3,"text":"Finish with fresh lime juice and chopped cilantro before serving."}]'::jsonb,
    '{"calories":340,"proteinG":13,"carbsG":62,"fatG":5,"sugarG":9,"source":"estimated"}'::jsonb,
    '2026-11-10T00:00:00.000Z'::timestamptz,
    '2026-11-10T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000007'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Tuscan White Bean & Kale Soup',
    'Comforting vegetable broth soup packed with creamy cannellini beans, rosemary, and ribboned kale.',
    array['Italian']::text[],
    array['lunch', 'dinner']::text[],
    array['vegan', 'vegetarian', 'gluten-free', 'dairy-free']::text[],
    '{}'::text[],
    4,
    35,
    '/images/recipes/tuscan-bean-soup.svg',
    '[{"name":"cannellini beans","amount":3,"unit":"cups"},{"name":"tuscan kale","amount":3,"unit":"cups"},{"name":"vegetable broth","amount":4,"unit":"cups"},{"name":"carrots","amount":2,"unit":"whole"},{"name":"garlic cloves","amount":3,"unit":"cloves"}]'::jsonb,
    '[{"stepNumber":1,"text":"Saute diced carrots, celery, and garlic in olive oil until fragrant and softened."},{"stepNumber":2,"text":"Add cannellini beans, vegetable broth, and rosemary; simmer for 18 minutes."},{"stepNumber":3,"text":"Fold in chopped tuscan kale and cook 4 minutes until wilted and bright green."}]'::jsonb,
    '{"calories":285,"proteinG":14,"carbsG":44,"fatG":6,"sugarG":5,"source":"estimated"}'::jsonb,
    '2026-11-09T00:00:00.000Z'::timestamptz,
    '2026-11-09T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000008'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Spiced Red Lentil Coconut Dahl',
    'Velvety red lentils simmered with turmeric, ginger, tomatoes, and creamy coconut milk.',
    array['Indian']::text[],
    array['dinner', 'lunch']::text[],
    array['vegan', 'vegetarian', 'gluten-free', 'dairy-free', 'high-protein']::text[],
    '{}'::text[],
    4,
    30,
    '/images/recipes/red-lentil-dahl.svg',
    '[{"name":"red lentils","amount":1.5,"unit":"cups"},{"name":"coconut milk","amount":1,"unit":"cup"},{"name":"diced tomatoes","amount":1.5,"unit":"cups"},{"name":"ground turmeric","amount":1,"unit":"tsp"},{"name":"vegetable broth","amount":2.5,"unit":"cups"}]'::jsonb,
    '[{"stepNumber":1,"text":"Bloom garlic, ginger, turmeric, and cumin in a heavy pot for 1 minute."},{"stepNumber":2,"text":"Add rinsed red lentils, diced tomatoes, coconut milk, and vegetable broth; bring to a gentle simmer."},{"stepNumber":3,"text":"Simmer 20 minutes, stirring occasionally, until lentils break down into a creamy stew."}]'::jsonb,
    '{"calories":380,"proteinG":18,"carbsG":50,"fatG":12,"sugarG":5,"source":"estimated"}'::jsonb,
    '2026-11-08T00:00:00.000Z'::timestamptz,
    '2026-11-08T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000009'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Greek Yogurt Walnut & Honey Parfait',
    'Thick strained Greek yogurt layered with toasted walnuts, crisp apple slices, and wildflower honey.',
    array['Mediterranean']::text[],
    array['breakfast', 'snack']::text[],
    array['vegetarian', 'gluten-free', 'high-protein']::text[],
    array['dairy', 'tree-nut']::text[],
    1,
    5,
    '/images/recipes/walnut-yogurt-parfait.svg',
    '[{"name":"greek yogurt","amount":1,"unit":"cup"},{"name":"walnuts","amount":0.25,"unit":"cup"},{"name":"honey","amount":1,"unit":"tbsp"},{"name":"fresh figs or apple","amount":0.5,"unit":"cup"}]'::jsonb,
    '[{"stepNumber":1,"text":"Spoon Greek yogurt into a chilled bowl or glass."},{"stepNumber":2,"text":"Layer with sliced fruit and roughly chopped toasted walnuts."},{"stepNumber":3,"text":"Drizzle with honey and a pinch of cinnamon just before serving."}]'::jsonb,
    '{"calories":350,"proteinG":23,"carbsG":28,"fatG":17,"sugarG":18,"source":"estimated"}'::jsonb,
    '2026-11-07T00:00:00.000Z'::timestamptz,
    '2026-11-07T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000010'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Roasted Red Pepper Hummus & Crudites',
    'Silky whipped chickpea and roasted red pepper dip paired with crunchy carrot and bell pepper sticks.',
    array['Middle Eastern']::text[],
    array['snack']::text[],
    array['vegan', 'vegetarian', 'gluten-free', 'dairy-free']::text[],
    array['sesame']::text[],
    4,
    12,
    '/images/recipes/red-pepper-hummus.svg',
    '[{"name":"cooked chickpeas","amount":1.5,"unit":"cups"},{"name":"roasted red peppers","amount":0.75,"unit":"cup"},{"name":"tahini","amount":3,"unit":"tbsp"},{"name":"carrot sticks","amount":2,"unit":"cups"},{"name":"lemon juice","amount":2,"unit":"tbsp"}]'::jsonb,
    '[{"stepNumber":1,"text":"Blend chickpeas, roasted red peppers, tahini, lemon juice, and garlic until ultra smooth."},{"stepNumber":2,"text":"Stream in 2 tablespoons ice-cold water to lighten the texture."},{"stepNumber":3,"text":"Transfer to a shallow bowl, drizzle with olive oil, and serve with fresh carrot sticks."}]'::jsonb,
    '{"calories":215,"proteinG":8,"carbsG":24,"fatG":10,"sugarG":5,"source":"estimated"}'::jsonb,
    '2026-11-06T00:00:00.000Z'::timestamptz,
    '2026-11-06T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000011'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Garlic Shrimp Zucchini Noodles',
    'Quick seared shrimp tossed with spiralized zucchini ribbons, cherry tomatoes, and fresh basil.',
    array['Italian']::text[],
    array['dinner']::text[],
    array['gluten-free', 'dairy-free', 'low-carb', 'high-protein', 'pescatarian']::text[],
    array['shellfish', 'seafood']::text[],
    2,
    18,
    '/images/recipes/garlic-shrimp-zoodles.svg',
    '[{"name":"peeled shrimp","amount":300,"unit":"g"},{"name":"spiralized zucchini","amount":4,"unit":"cups"},{"name":"cherry tomatoes","amount":1,"unit":"cup"},{"name":"garlic cloves","amount":3,"unit":"cloves"},{"name":"olive oil","amount":1.5,"unit":"tbsp"}]'::jsonb,
    '[{"stepNumber":1,"text":"Sear shrimp in olive oil and minced garlic for 2 minutes per side until pink."},{"stepNumber":2,"text":"Add halved cherry tomatoes and spiralized zucchini; toss for 2 minutes until just tender."},{"stepNumber":3,"text":"Finish with lemon zest, black pepper, and torn fresh basil leaves."}]'::jsonb,
    '{"calories":295,"proteinG":32,"carbsG":11,"fatG":13,"sugarG":6,"source":"estimated"}'::jsonb,
    '2026-11-05T00:00:00.000Z'::timestamptz,
    '2026-11-05T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000012'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Peanut Satay Chicken Lettuce Wraps',
    'Savory minced chicken glazed in creamy peanut-lime sauce tucked inside crisp butter lettuce cups.',
    array['Asian']::text[],
    array['lunch', 'dinner']::text[],
    array['gluten-free', 'dairy-free', 'high-protein', 'low-carb']::text[],
    array['peanut', 'soy']::text[],
    3,
    20,
    '/images/recipes/peanut-chicken-wraps.svg',
    '[{"name":"ground chicken","amount":450,"unit":"g"},{"name":"creamy peanut butter","amount":3,"unit":"tbsp"},{"name":"tamari soy sauce","amount":2,"unit":"tbsp"},{"name":"butter lettuce leaves","amount":12,"unit":"leaves"},{"name":"shredded carrots","amount":1,"unit":"cup"}]'::jsonb,
    '[{"stepNumber":1,"text":"Brown ground chicken in a skillet over medium-high heat until cooked through."},{"stepNumber":2,"text":"Whisk peanut butter, tamari, lime juice, and warm water, then stir into the skillet."},{"stepNumber":3,"text":"Spoon warm satay chicken into crisp butter lettuce leaves and top with shredded carrots."}]'::jsonb,
    '{"calories":375,"proteinG":34,"carbsG":12,"fatG":21,"sugarG":4,"source":"estimated"}'::jsonb,
    '2026-11-04T00:00:00.000Z'::timestamptz,
    '2026-11-04T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000013'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Banana Oat Almond Energy Bites',
    'No-bake rolled oat bites bound with ripe mashed banana, creamy almond butter, and cinnamon.',
    array['American']::text[],
    array['snack', 'breakfast']::text[],
    array['vegan', 'vegetarian', 'dairy-free']::text[],
    array['tree-nut']::text[],
    6,
    15,
    '/images/recipes/banana-oat-bites.svg',
    '[{"name":"rolled oats","amount":1.5,"unit":"cups"},{"name":"ripe banana","amount":1,"unit":"whole"},{"name":"almond butter","amount":0.5,"unit":"cup"},{"name":"ground cinnamon","amount":1,"unit":"tsp"},{"name":"chia seeds","amount":1,"unit":"tbsp"}]'::jsonb,
    '[{"stepNumber":1,"text":"Mash ripe banana in a mixing bowl until smooth."},{"stepNumber":2,"text":"Stir in almond butter, rolled oats, chia seeds, and cinnamon until a thick dough forms."},{"stepNumber":3,"text":"Roll into 12 bite-sized spheres and chill 20 minutes to firm up."}]'::jsonb,
    '{"calories":195,"proteinG":6,"carbsG":21,"fatG":10,"sugarG":4,"source":"estimated"}'::jsonb,
    '2026-11-03T00:00:00.000Z'::timestamptz,
    '2026-11-03T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000014'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Spinach & Feta Baked Egg Muffins',
    'Portable baked egg cups studded with wilted baby spinach, tangy feta cheese, and scallions.',
    array['Mediterranean']::text[],
    array['breakfast', 'snack']::text[],
    array['vegetarian', 'gluten-free', 'low-carb', 'high-protein']::text[],
    array['egg', 'dairy']::text[],
    6,
    25,
    '/images/recipes/spinach-feta-egg-muffins.svg',
    '[{"name":"eggs","amount":8,"unit":"whole"},{"name":"baby spinach","amount":2,"unit":"cups"},{"name":"crumbled feta","amount":0.5,"unit":"cup"},{"name":"scallions","amount":3,"unit":"stalks"}]'::jsonb,
    '[{"stepNumber":1,"text":"Heat oven to 180C and lightly oil a 12-cup muffin tin."},{"stepNumber":2,"text":"Divide chopped spinach, scallions, and feta among the muffin cups."},{"stepNumber":3,"text":"Whisk eggs with black pepper, pour evenly over the greens, and bake 18 minutes until set."}]'::jsonb,
    '{"calories":165,"proteinG":12,"carbsG":2,"fatG":12,"sugarG":1,"source":"estimated"}'::jsonb,
    '2026-11-02T00:00:00.000Z'::timestamptz,
    '2026-11-02T00:00:00.000Z'::timestamptz
  ),
  (
    '10000000-0000-4000-8000-000000000015'::uuid,
    null,
    'curated',
    true,
    'CookBook Test Kitchen',
    'Whole Wheat Margherita Flatbread',
    'Crisp baked flatbread topped with crushed San Marzano tomatoes, fresh mozzarella, and sweet basil.',
    array['Italian']::text[],
    array['lunch', 'dinner']::text[],
    array['vegetarian']::text[],
    array['dairy', 'gluten', 'wheat']::text[],
    2,
    20,
    '/images/recipes/margherita-flatbread.svg',
    '[{"name":"whole wheat flatbread","amount":2,"unit":"pieces"},{"name":"crushed tomatoes","amount":0.75,"unit":"cup"},{"name":"fresh mozzarella","amount":120,"unit":"g"},{"name":"fresh basil leaves","amount":0.5,"unit":"cup"}]'::jsonb,
    '[{"stepNumber":1,"text":"Heat oven to 220C and place flatbreads on a preheated baking sheet."},{"stepNumber":2,"text":"Spread crushed tomatoes thinly and scatter sliced fresh mozzarella on top."},{"stepNumber":3,"text":"Bake for 10 minutes until cheese bubbles, then top with fresh basil leaves."}]'::jsonb,
    '{"calories":420,"proteinG":20,"carbsG":48,"fatG":16,"sugarG":6,"source":"estimated"}'::jsonb,
    '2026-11-01T00:00:00.000Z'::timestamptz,
    '2026-11-01T00:00:00.000Z'::timestamptz
  )
on conflict (id) do nothing;
