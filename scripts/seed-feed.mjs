import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const repoRoot = path.resolve(import.meta.dirname, "..");
const envLocalPath = path.join(repoRoot, ".env.local");

if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envLocalPath);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment / .env.local",
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const TEST_CHEFS = [
  {
    key: "maya",
    email: "maya.lin@cookbook-test.local",
    username: "chef-maya",
    displayName: "Maya Lin",
    bio: "Home baker & weeknight noodle enthusiast. Always testing chili crisp ratios.",
  },
  {
    key: "kenji",
    email: "kenji.sato@cookbook-test.local",
    username: "chef-kenji",
    displayName: "Kenji Sato",
    bio: "Cast-iron skillet loyalist. High-protein lunches and cozy Japanese comfort food.",
  },
  {
    key: "elena",
    email: "elena.rossi@cookbook-test.local",
    username: "chef-elena",
    displayName: "Elena Rossi",
    bio: "Seasonal Mediterranean cooking, bright herbs, and 30-minute pantry dinners.",
  },
  {
    key: "mateo",
    email: "mateo.alvarez@cookbook-test.local",
    username: "chef-mateo",
    displayName: "Mateo Alvarez",
    bio: "Street-style tacos, charred salsas, and slow-simmered weekend beans.",
  },
];

async function ensureTestChefs() {
  const { data: existingProfiles, error: profileErr } = await supabase
    .from("profiles")
    .select("id, username")
    .in(
      "username",
      TEST_CHEFS.map((c) => c.username),
    );

  if (profileErr) {
    throw new Error(`Failed to query profiles: ${profileErr.message}`);
  }

  const profileByUsername = new Map(
    (existingProfiles ?? []).map((p) => [p.username, p.id]),
  );

  let authUsers = null;
  const idsByKey = new Map();

  for (const chef of TEST_CHEFS) {
    let userId = profileByUsername.get(chef.username);

    if (!userId) {
      if (!authUsers) {
        const { data, error } = await supabase.auth.admin.listUsers({
          page: 1,
          perPage: 200,
        });
        if (error) {
          throw new Error(`Failed to list auth users: ${error.message}`);
        }
        authUsers = data.users ?? [];
      }

      const existingAuth = authUsers.find(
        (u) => u.email?.toLowerCase() === chef.email.toLowerCase(),
      );

      if (existingAuth) {
        userId = existingAuth.id;
      } else {
        const { data: created, error: createErr } =
          await supabase.auth.admin.createUser({
            email: chef.email,
            password: "CookbookTestChef!2026",
            email_confirm: true,
            user_metadata: {
              display_name: chef.displayName,
              username: chef.username,
            },
          });

        if (createErr || !created.user) {
          throw new Error(
            `Failed to create test chef ${chef.username}: ${createErr?.message ?? "unknown error"}`,
          );
        }
        userId = created.user.id;
      }
    }

    const { error: upsertProfileErr } = await supabase.from("profiles").upsert(
      {
        id: userId,
        username: chef.username,
        display_name: chef.displayName,
        bio: chef.bio,
      },
      { onConflict: "id" },
    );

    if (upsertProfileErr) {
      throw new Error(
        `Failed to update profile for ${chef.username}: ${upsertProfileErr.message}`,
      );
    }

    idsByKey.set(chef.key, {
      id: userId,
      displayName: chef.displayName,
      username: chef.username,
    });
  }

  return idsByKey;
}

function buildFeedRecipes(chefs) {
  return [
    {
      id: "20000000-0000-4000-8000-000000000001",
      owner_id: chefs.get("maya").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("maya").displayName,
      title: "Spicy Garlic Chili Crisp Noodles",
      summary:
        "Chewy wheat noodles tossed in sizzling garlic, toasted sesame, and house chili crisp with crisp scallions.",
      cuisines: ["Asian"],
      meal_slots: ["dinner", "lunch"],
      diet_tags: ["vegan", "vegetarian", "dairy-free"],
      intolerances: ["gluten", "wheat", "soy", "sesame"],
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 8,
      image_url: "/images/recipes/tofu-ginger-stirfry.svg",
      ingredients: [
        { name: "wheat noodles", amount: 220, unit: "g" },
        { name: "chili crisp", amount: 2, unit: "tbsp" },
        { name: "garlic cloves", amount: 4, unit: "cloves" },
        { name: "soy sauce", amount: 2, unit: "tbsp" },
        { name: "scallions", amount: 3, unit: "stalks" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Boil wheat noodles until just al dente, reserving 1/4 cup of starchy cooking water.",
        },
        {
          stepNumber: 2,
          text: "Whisk soy sauce, chili crisp, and minced garlic in a warm serving bowl.",
        },
        {
          stepNumber: 3,
          text: "Toss hot noodles with the sauce and a splash of pasta water, then top with sliced scallions.",
        },
      ],
      nutrition_per_serving: {
        calories: 465,
        proteinG: 14,
        carbsG: 66,
        fatG: 16,
        sugarG: 3,
        source: "estimated",
      },
      created_at: "2026-12-06T15:30:00.000Z",
      updated_at: "2026-12-06T15:30:00.000Z",
    },
    {
      id: "20000000-0000-4000-8000-000000000002",
      owner_id: chefs.get("kenji").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("kenji").displayName,
      title: "Miso Butter Glazed Salmon Rice Bowl",
      summary:
        "Caramelized white miso salmon fillets served over steamed rice with crisp cucumber and charred greens.",
      cuisines: ["Asian"],
      meal_slots: ["dinner", "lunch"],
      diet_tags: ["high-protein", "pescatarian", "gluten-free"],
      intolerances: ["seafood", "soy", "dairy"],
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 15,
      image_url: "/images/recipes/roasted-salmon-greens.svg",
      ingredients: [
        { name: "salmon fillets", amount: 2, unit: "pieces" },
        { name: "white miso paste", amount: 2, unit: "tbsp" },
        { name: "unsalted butter", amount: 1, unit: "tbsp" },
        { name: "steamed jasmine rice", amount: 2, unit: "cups" },
        { name: "broccoli florets", amount: 2, unit: "cups" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Stir white miso paste with softened butter and a splash of warm water until spreadable.",
        },
        {
          stepNumber: 2,
          text: "Broil or roast salmon fillets brushed with miso butter for 10 minutes until blistered on top.",
        },
        {
          stepNumber: 3,
          text: "Serve over warm rice alongside roasted broccoli florets.",
        },
      ],
      nutrition_per_serving: {
        calories: 540,
        proteinG: 39,
        carbsG: 48,
        fatG: 21,
        sugarG: 4,
        source: "estimated",
      },
      created_at: "2026-12-06T12:15:00.000Z",
      updated_at: "2026-12-06T12:15:00.000Z",
    },
    {
      id: "20000000-0000-4000-8000-000000000003",
      owner_id: chefs.get("mateo").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("mateo").displayName,
      title: "Charred Corn & Black Bean Street Tacos",
      summary:
        "Smoky skillet-charred sweet corn and cumin black beans folded into warm corn tortillas with lime.",
      cuisines: ["Mexican"],
      meal_slots: ["dinner"],
      diet_tags: ["vegan", "vegetarian", "gluten-free", "dairy-free"],
      intolerances: [],
      servings: 4,
      prep_minutes: 12,
      cook_minutes: 15,
      image_url: "/images/recipes/black-bean-taco-skillet.svg",
      ingredients: [
        { name: "corn tortillas", amount: 8, unit: "pieces" },
        { name: "black beans", amount: 2, unit: "cups" },
        { name: "sweet corn kernels", amount: 1.5, unit: "cups" },
        { name: "ground cumin", amount: 1, unit: "tsp" },
        { name: "fresh lime", amount: 2, unit: "whole" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Char corn kernels in a dry cast-iron skillet over high heat until blistered.",
        },
        {
          stepNumber: 2,
          text: "Add black beans, cumin, and a squeeze of lime; warm through for 5 minutes.",
        },
        {
          stepNumber: 3,
          text: "Spoon into warmed corn tortillas and serve with extra lime wedges.",
        },
      ],
      nutrition_per_serving: {
        calories: 330,
        proteinG: 12,
        carbsG: 58,
        fatG: 5,
        sugarG: 5,
        source: "estimated",
      },
      created_at: "2026-12-05T19:45:00.000Z",
      updated_at: "2026-12-05T19:45:00.000Z",
    },
    {
      id: "20000000-0000-4000-8000-000000000004",
      owner_id: chefs.get("elena").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("elena").displayName,
      title: "Crispy Chickpea & Lemon Tahini Mezze",
      summary:
        "Golden spiced chickpeas over crisp baby spinach and cucumber with a bright lemon-tahini drizzle.",
      cuisines: ["Mediterranean"],
      meal_slots: ["lunch", "snack"],
      diet_tags: ["vegan", "vegetarian", "gluten-free", "dairy-free"],
      intolerances: ["sesame"],
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 12,
      image_url: "/images/recipes/chickpea-herb-bowl.svg",
      ingredients: [
        { name: "cooked chickpeas", amount: 2, unit: "cups" },
        { name: "tahini", amount: 2, unit: "tbsp" },
        { name: "lemon juice", amount: 2, unit: "tbsp" },
        { name: "cucumber", amount: 1, unit: "whole" },
        { name: "baby spinach", amount: 2, unit: "cups" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Crisp drained chickpeas in olive oil with smoked paprika and sea salt for 10 minutes.",
        },
        {
          stepNumber: 2,
          text: "Whisk tahini, lemon juice, and cold water until silky and pourable.",
        },
        {
          stepNumber: 3,
          text: "Layer spinach, diced cucumber, and warm chickpeas in bowls and drizzle with tahini sauce.",
        },
      ],
      nutrition_per_serving: {
        calories: 395,
        proteinG: 15,
        carbsG: 44,
        fatG: 17,
        sugarG: 5,
        source: "estimated",
      },
      created_at: "2026-12-05T11:20:00.000Z",
      updated_at: "2026-12-05T11:20:00.000Z",
    },
    {
      id: "20000000-0000-4000-8000-000000000005",
      owner_id: chefs.get("elena").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("elena").displayName,
      title: "Whipped Feta & Roasted Tomato Flatbread",
      summary:
        "Crisp whole-grain flatbread layered with crushed tomatoes, melty mozzarella, and fresh basil.",
      cuisines: ["Italian", "Mediterranean"],
      meal_slots: ["lunch", "dinner"],
      diet_tags: ["vegetarian"],
      intolerances: ["dairy", "gluten", "wheat"],
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 12,
      image_url: "/images/recipes/margherita-flatbread.svg",
      ingredients: [
        { name: "whole wheat flatbread", amount: 2, unit: "pieces" },
        { name: "crushed tomatoes", amount: 0.75, unit: "cup" },
        { name: "fresh mozzarella", amount: 110, unit: "g" },
        { name: "fresh basil leaves", amount: 0.5, unit: "cup" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Preheat oven to 220C with a baking sheet inside.",
        },
        {
          stepNumber: 2,
          text: "Spread crushed tomatoes over flatbreads and top with torn mozzarella.",
        },
        {
          stepNumber: 3,
          text: "Bake 10 to 12 minutes until crisp and bubbling, then scatter fresh basil on top.",
        },
      ],
      nutrition_per_serving: {
        calories: 410,
        proteinG: 19,
        carbsG: 46,
        fatG: 16,
        sugarG: 5,
        source: "estimated",
      },
      created_at: "2026-12-04T18:00:00.000Z",
      updated_at: "2026-12-04T18:00:00.000Z",
    },
    {
      id: "20000000-0000-4000-8000-000000000006",
      owner_id: chefs.get("maya").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("maya").displayName,
      title: "Maple Cinnamon Overnight Chia Oats",
      summary:
        "Creamy make-ahead oats steeped with chia seeds, Greek yogurt, warm cinnamon, and fresh berries.",
      cuisines: ["American"],
      meal_slots: ["breakfast"],
      diet_tags: ["vegetarian"],
      intolerances: ["dairy"],
      servings: 2,
      prep_minutes: 8,
      cook_minutes: 0,
      image_url: "/images/recipes/berry-overnight-oats.svg",
      ingredients: [
        { name: "rolled oats", amount: 1, unit: "cup" },
        { name: "plain yogurt", amount: 0.75, unit: "cup" },
        { name: "chia seeds", amount: 2, unit: "tbsp" },
        { name: "maple syrup", amount: 1.5, unit: "tbsp" },
        { name: "mixed berries", amount: 1, unit: "cup" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Stir oats, yogurt, chia seeds, maple syrup, and a pinch of cinnamon in two jars.",
        },
        {
          stepNumber: 2,
          text: "Fold in mixed berries, seal, and refrigerate overnight.",
        },
      ],
      nutrition_per_serving: {
        calories: 305,
        proteinG: 13,
        carbsG: 47,
        fatG: 7,
        sugarG: 11,
        source: "estimated",
      },
      created_at: "2026-12-04T08:30:00.000Z",
      updated_at: "2026-12-04T08:30:00.000Z",
    },
    {
      id: "20000000-0000-4000-8000-000000000007",
      owner_id: chefs.get("kenji").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("kenji").displayName,
      title: "Garlicky Shrimp & Herb Zucchini Ribbons",
      summary:
        "Fast 15-minute seared shrimp with blistered cherry tomatoes, garlic olive oil, and zucchini noodles.",
      cuisines: ["Italian"],
      meal_slots: ["dinner"],
      diet_tags: [
        "high-protein",
        "low-carb",
        "pescatarian",
        "gluten-free",
        "dairy-free",
      ],
      intolerances: ["shellfish", "seafood"],
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 8,
      image_url: "/images/recipes/garlic-shrimp-zoodles.svg",
      ingredients: [
        { name: "peeled shrimp", amount: 300, unit: "g" },
        { name: "spiralized zucchini", amount: 4, unit: "cups" },
        { name: "cherry tomatoes", amount: 1, unit: "cup" },
        { name: "garlic cloves", amount: 3, unit: "cloves" },
        { name: "olive oil", amount: 1.5, unit: "tbsp" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Sear shrimp in garlic-infused olive oil for 2 minutes per side until pink.",
        },
        {
          stepNumber: 2,
          text: "Toss in halved cherry tomatoes and zucchini ribbons for 2 minutes until just tender.",
        },
      ],
      nutrition_per_serving: {
        calories: 290,
        proteinG: 31,
        carbsG: 11,
        fatG: 13,
        sugarG: 6,
        source: "estimated",
      },
      created_at: "2026-12-03T17:10:00.000Z",
      updated_at: "2026-12-03T17:10:00.000Z",
    },
    {
      id: "20000000-0000-4000-8000-000000000008",
      owner_id: chefs.get("mateo").id,
      source: "custom",
      is_public: true,
      author_name: chefs.get("mateo").displayName,
      title: "Smoky White Bean & Kale Skillet Soup",
      summary:
        "Hearty one-pot cannellini beans simmered with rosemary, sweet carrots, and ribboned Tuscan kale.",
      cuisines: ["Italian"],
      meal_slots: ["lunch", "dinner"],
      diet_tags: ["vegan", "vegetarian", "gluten-free", "dairy-free"],
      intolerances: [],
      servings: 4,
      prep_minutes: 12,
      cook_minutes: 22,
      image_url: "/images/recipes/tuscan-bean-soup.svg",
      ingredients: [
        { name: "cannellini beans", amount: 3, unit: "cups" },
        { name: "tuscan kale", amount: 3, unit: "cups" },
        { name: "vegetable broth", amount: 4, unit: "cups" },
        { name: "carrots", amount: 2, unit: "whole" },
        { name: "garlic cloves", amount: 3, unit: "cloves" },
      ],
      instructions: [
        {
          stepNumber: 1,
          text: "Saute diced carrots and garlic in olive oil until fragrant.",
        },
        {
          stepNumber: 2,
          text: "Simmer cannellini beans and vegetable broth for 18 minutes, then fold in kale until wilted.",
        },
      ],
      nutrition_per_serving: {
        calories: 285,
        proteinG: 14,
        carbsG: 44,
        fatG: 6,
        sugarG: 5,
        source: "estimated",
      },
      created_at: "2026-12-02T14:00:00.000Z",
      updated_at: "2026-12-02T14:00:00.000Z",
    },
  ];
}

function buildLikes(chefs) {
  const maya = chefs.get("maya").id;
  const kenji = chefs.get("kenji").id;
  const elena = chefs.get("elena").id;
  const mateo = chefs.get("mateo").id;

  return [
    // Recipe 3 has 3 likes (tops Most Liked!)
    {
      recipe_id: "20000000-0000-4000-8000-000000000003",
      user_id: maya,
      created_at: "2026-12-06T09:00:00.000Z",
    },
    {
      recipe_id: "20000000-0000-4000-8000-000000000003",
      user_id: kenji,
      created_at: "2026-12-06T09:15:00.000Z",
    },
    {
      recipe_id: "20000000-0000-4000-8000-000000000003",
      user_id: elena,
      created_at: "2026-12-06T09:30:00.000Z",
    },
    // Recipe 2 has 2 likes
    {
      recipe_id: "20000000-0000-4000-8000-000000000002",
      user_id: maya,
      created_at: "2026-12-06T13:00:00.000Z",
    },
    {
      recipe_id: "20000000-0000-4000-8000-000000000002",
      user_id: mateo,
      created_at: "2026-12-06T13:20:00.000Z",
    },
    // Recipe 1 has 1 like
    {
      recipe_id: "20000000-0000-4000-8000-000000000001",
      user_id: kenji,
      created_at: "2026-12-06T16:00:00.000Z",
    },
    // Recipe 4 has 2 likes
    {
      recipe_id: "20000000-0000-4000-8000-000000000004",
      user_id: maya,
      created_at: "2026-12-05T15:00:00.000Z",
    },
    {
      recipe_id: "20000000-0000-4000-8000-000000000004",
      user_id: mateo,
      created_at: "2026-12-05T15:10:00.000Z",
    },
  ];
}

function buildComments(chefs) {
  return [
    {
      id: "30000000-0000-4000-8000-000000000001",
      recipe_id: "20000000-0000-4000-8000-000000000001",
      user_id: chefs.get("kenji").id,
      body: "That splash of starchy noodle water makes the chili crisp coat every strand!",
      created_at: "2026-12-06T16:05:00.000Z",
      updated_at: "2026-12-06T16:05:00.000Z",
    },
    {
      id: "30000000-0000-4000-8000-000000000002",
      recipe_id: "20000000-0000-4000-8000-000000000002",
      user_id: chefs.get("maya").id,
      body: "Made this for lunch today—broiling at the end gives the miso butter such a good glaze.",
      created_at: "2026-12-06T13:10:00.000Z",
      updated_at: "2026-12-06T13:10:00.000Z",
    },
    {
      id: "30000000-0000-4000-8000-000000000003",
      recipe_id: "20000000-0000-4000-8000-000000000003",
      user_id: chefs.get("elena").id,
      body: "Blistering the corn in a dry cast-iron pan is such a great tip.",
      created_at: "2026-12-06T09:35:00.000Z",
      updated_at: "2026-12-06T09:35:00.000Z",
    },
    {
      id: "30000000-0000-4000-8000-000000000004",
      recipe_id: "20000000-0000-4000-8000-000000000003",
      user_id: chefs.get("maya").id,
      body: "Added a little pickled red onion on top and it was unreal.",
      created_at: "2026-12-06T10:00:00.000Z",
      updated_at: "2026-12-06T10:00:00.000Z",
    },
  ];
}

async function main() {
  const chefs = await ensureTestChefs();
  const recipes = buildFeedRecipes(chefs);

  const { error: recipeErr } = await supabase
    .from("recipes")
    .upsert(recipes, { onConflict: "id" });

  if (recipeErr) {
    throw new Error(`Failed to upsert feed recipes: ${recipeErr.message}`);
  }

  const likes = buildLikes(chefs);
  const { error: likesErr } = await supabase
    .from("recipe_likes")
    .upsert(likes, { onConflict: "user_id,recipe_id" });

  if (likesErr) {
    throw new Error(`Failed to upsert recipe likes: ${likesErr.message}`);
  }

  const comments = buildComments(chefs);
  const { error: commentsErr } = await supabase
    .from("recipe_comments")
    .upsert(comments, { onConflict: "id" });

  if (commentsErr) {
    throw new Error(
      `Failed to upsert recipe comments: ${commentsErr.message}`,
    );
  }

  console.log(
    `Seeded ${chefs.size} test chefs, ${recipes.length} user-made feed recipes, ${likes.length} likes, and ${comments.length} comments.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
