import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import {
  createCookBookApp,
  createCookBookRouteContext,
  getCookBookApp,
} from "@/lib/app";
import { SESSION_COOKIE_NAME } from "@/lib/backend";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import type { Recipe } from "@/lib/domain/types";

function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "recipe-1",
    ownerId: "user-1",
    source: "custom",
    isPublic: true,
    sourceRecipeId: null,
    authorName: "Chef Ada",
    title: "Garlic Lemon Pasta",
    summary: "Bright weeknight pasta.",
    cuisines: ["Italian"],
    mealSlots: ["dinner"],
    dietTags: ["vegetarian"],
    intolerances: [],
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 15,
    imageUrl: null,
    sourceUrl: null,
    ingredients: [
      { name: "Spaghetti", amount: 200, unit: "g" },
      { name: "Garlic", amount: 3, unit: "cloves" },
    ],
    instructions: [
      { stepNumber: 1, text: "Boil pasta." },
      { stepNumber: 2, text: "Toss with garlic and lemon." },
    ],
    nutritionPerServing: {
      calories: 480,
      proteinG: 16,
      carbsG: 72,
      fatG: 14,
      sugarG: 3,
      source: "manual",
    },
    isFavorite: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function createTestHarness(recipes: Recipe[] = []) {
  const store = createInMemoryStore({
    recipes,
    oauthConfig: {
      googleAuthUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      codes: {
        "valid-oauth-code": {
          id: "oauth-user-1",
          email: "oauth@example.com",
          displayName: "OAuth Chef",
        },
      },
    },
  });
  let token: string | null = null;
  const persistence = createInMemoryPersistenceAdapter({
    store,
    getSessionToken: () => token,
    setSessionToken: (next) => {
      token = next;
    },
  });
  const app = createCookBookApp(persistence);
  return { app, persistence, store, getToken: () => token };
}

describe("CookBookApp contract suite — Slice 1: Auth, Profile & Top 3", () => {
  it("validates sign-up/sign-in inputs with Zod fieldErrors and enforces session guards on profile", async () => {
    const { app } = createTestHarness();

    const anonProfile = await app.getProfile();
    expect(anonProfile.ok).toBe(false);
    if (!anonProfile.ok) {
      expect(anonProfile.error.code).toBe("unauthorized");
    }

    const badSignUp = await app.signUpWithEmail({
      email: "not-an-email",
      password: "short",
      displayName: "A",
      username: "admin",
    });
    expect(badSignUp.ok).toBe(false);
    if (!badSignUp.ok) {
      expect(badSignUp.error.code).toBe("validation_error");
      expect(badSignUp.error.fieldErrors?.email).toBeDefined();
      expect(badSignUp.error.fieldErrors?.password).toBeDefined();
      expect(badSignUp.error.fieldErrors?.displayName).toBeDefined();
      expect(badSignUp.error.fieldErrors?.username).toBeDefined();
    }

    const signedUp = await app.signUpWithEmail({
      email: "Ada@Example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "Chef_Ada",
    });
    expect(signedUp.ok).toBe(true);
    if (!signedUp.ok) return;
    expect(signedUp.data.session?.user.email).toBe("ada@example.com");
    expect(signedUp.data.session?.user.username).toBe("chef_ada");

    const otherProfile = await app.getProfile("other-user-id");
    expect(otherProfile.ok).toBe(false);
    if (!otherProfile.ok) {
      expect(otherProfile.error.code).toBe("forbidden");
    }

    await app.signOut();
    expect(await app.getSession()).toBeNull();

    const badSignIn = await app.signInWithEmail({
      email: "bad",
      password: "",
    });
    expect(badSignIn.ok).toBe(false);
    if (!badSignIn.ok) {
      expect(badSignIn.error.code).toBe("validation_error");
    }
  });

  it("enforces Top 3 pin limits, public-only pinning, and public profile redaction", async () => {
    const publicRecipes = [
      makeRecipe({ id: "pub-1", ownerId: "user-ada", title: "Pub 1" }),
      makeRecipe({ id: "pub-2", ownerId: "user-ada", title: "Pub 2" }),
      makeRecipe({ id: "pub-3", ownerId: "user-ada", title: "Pub 3" }),
      makeRecipe({ id: "pub-4", ownerId: "user-ada", title: "Pub 4" }),
      makeRecipe({
        id: "priv-1",
        ownerId: "user-ada",
        title: "Private Draft",
        isPublic: false,
      }),
    ];
    const { app, store } = createTestHarness(publicRecipes);

    const signup = await app.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });
    expect(signup.ok).toBe(true);
    if (!signup.ok || !signup.data.session) return;

    // Reassign recipe ownerIds to the signed-up user
    for (const r of store.recipes) {
      r.ownerId = signup.data.session.user.id;
    }

    const pinPrivate = await app.setTopRecipePinned("priv-1", true);
    expect(pinPrivate.ok).toBe(false);
    if (!pinPrivate.ok) {
      expect(pinPrivate.error.code).toBe("validation_error");
      expect(pinPrivate.error.fieldErrors?.topRecipeIds).toBeDefined();
    }

    await app.setTopRecipePinned("pub-1", true);
    await app.setTopRecipePinned("pub-2", true);
    const pin3 = await app.setTopRecipePinned("pub-3", true);
    expect(pin3.ok).toBe(true);
    if (pin3.ok) {
      expect(pin3.data.topRecipeIds).toEqual(["pub-1", "pub-2", "pub-3"]);
    }

    // Idempotent re-pinning of an already pinned recipe succeeds
    const rePin = await app.setTopRecipePinned("pub-2", true);
    expect(rePin.ok).toBe(true);

    // 4th pin is rejected
    const pin4 = await app.setTopRecipePinned("pub-4", true);
    expect(pin4.ok).toBe(false);
    if (!pin4.ok) {
      expect(pin4.error.code).toBe("validation_error");
      expect(pin4.error.fieldErrors?.topRecipeIds).toBeDefined();
    }

    // Public profile redacts ownerId and isFavorite on both topRecipes and publishedRecipes
    const publicProfile = await app.getPublicProfileByUsername("chef_ada");
    expect(publicProfile.ok).toBe(true);
    if (publicProfile.ok) {
      expect(publicProfile.data.topRecipes).toHaveLength(3);
      expect(publicProfile.data.publishedRecipes).toHaveLength(4);
      for (const r of [
        ...publicProfile.data.topRecipes,
        ...publicProfile.data.publishedRecipes,
      ]) {
        expect(r.ownerId).toBeNull();
        expect(r.isFavorite).toBeUndefined();
      }
    }

    const unpin = await app.setTopRecipePinned("pub-2", false);
    expect(unpin.ok).toBe(true);
    if (unpin.ok) {
      expect(unpin.data.topRecipeIds).toEqual(["pub-1", "pub-3"]);
    }

    // Concurrent Promise.all pin/unpin calls preserve all atomic updates
    await app.setTopRecipePinned("pub-1", false);
    await app.setTopRecipePinned("pub-3", false);
    const concurrentPins = await Promise.all([
      app.setTopRecipePinned("pub-1", true),
      app.setTopRecipePinned("pub-2", true),
      app.setTopRecipePinned("pub-3", true),
    ]);
    for (const res of concurrentPins) {
      expect(res.ok).toBe(true);
    }
    const afterConcurrent = await app.getProfile();
    expect(afterConcurrent.ok).toBe(true);
    if (afterConcurrent.ok) {
      expect(afterConcurrent.data.topRecipeIds).toEqual([
        "pub-1",
        "pub-2",
        "pub-3",
      ]);
    }
  });
});

describe("CookBookApp contract suite — Slice 2: Catalog, Cookbook, Variations & Publishing", () => {
  const validRecipePayload = {
    title: "Crispy Tofu Bowl",
    summary: "Savory weeknight bowl.",
    cuisines: ["Asian"],
    mealSlots: ["dinner"],
    dietTags: ["vegan"],
    intolerances: [],
    servings: 2,
    prepMinutes: 15,
    cookMinutes: 20,
    ingredients: [{ name: "Tofu", amount: 250, unit: "g" }],
    instructions: [{ stepNumber: 1, text: "Press and pan-sear tofu." }],
  };

  it("redacts public catalog queries and computes getCatalogRecipeDetail isOwner before redaction", async () => {
    const publicRecipe = makeRecipe({
      id: "cat-1",
      ownerId: "owner-1",
      title: "Owner Public Dish",
      isPublic: true,
      isFavorite: true,
    });
    const privateRecipe = makeRecipe({
      id: "priv-hidden",
      ownerId: "owner-1",
      title: "Secret Dish",
      isPublic: false,
    });

    const { app, store } = createTestHarness([publicRecipe, privateRecipe]);

    const signup = await app.signUpWithEmail({
      email: "owner@example.com",
      password: "Password123!",
      displayName: "Owner Chef",
      username: "owner_chef",
    });
    expect(signup.ok).toBe(true);
    if (!signup.ok || !signup.data.session) return;
    const ownerId = signup.data.session.user.id;
    store.recipes[0].ownerId = ownerId;
    store.recipes[1].ownerId = ownerId;

    const catalog = await app.queryCatalogRecipes({ query: "Owner" });
    expect(catalog.ok).toBe(true);
    if (catalog.ok) {
      expect(catalog.data.items).toHaveLength(1);
      expect(catalog.data.items[0].ownerId).toBeNull();
      expect(catalog.data.items[0].isFavorite).toBeUndefined();
    }

    const detail = await app.getCatalogRecipeDetail("cat-1");
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.data.isOwner).toBe(true);
      expect(detail.data.recipe.ownerId).toBeNull();
      expect(detail.data.recipe.isFavorite).toBeUndefined();
      expect(detail.data.recipe.authorUsername).toBe("owner_chef");
      expect(detail.data.viewer).toEqual({
        userId: ownerId,
        username: "owner_chef",
      });
    }

    const hiddenDetail = await app.getCatalogRecipeDetail("priv-hidden");
    expect(hiddenDetail.ok).toBe(false);
    if (!hiddenDetail.ok) {
      expect(hiddenDetail.error.code).toBe("not_found");
    }
  });

  it("enforces Variation draft attribution, idempotent saved_copy, Published Recipe source/@username gates, and Top 3 cascade cleanup", async () => {
    const upstream = makeRecipe({
      id: "upstream-1",
      ownerId: "curator-1",
      source: "curated",
      title: "Classic Tomato Soup",
      isPublic: true,
    });
    const { app, store } = createTestHarness([upstream]);

    // OAuth user starts without @username
    const oauthRes = await app.exchangeOAuthCode("valid-oauth-code");
    expect(oauthRes.ok).toBe(true);

    // 1. Idempotent saved_copy
    const save1 = await app.saveRecipeToCookbook("upstream-1");
    const save2 = await app.saveRecipeToCookbook("upstream-1");
    expect(save1.ok).toBe(true);
    expect(save2.ok).toBe(true);
    if (!save1.ok || !save2.ok) return;
    expect(save1.data.id).toBe(save2.data.id);
    expect(save1.data.source).toBe("saved_copy");

    // Publishing saved_copy is forbidden
    const pubSaved = await app.setRecipePublished(save1.data.id, true);
    expect(pubSaved.ok).toBe(false);
    if (!pubSaved.ok) {
      expect(pubSaved.error.code).toBe("forbidden");
    }

    // 2. Imported recipe cannot be published
    const imported = await app.createRecipe("imported", validRecipePayload);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.data.source).toBe("imported");
    const pubImported = await app.setRecipePublished(imported.data.id, true);
    expect(pubImported.ok).toBe(false);
    if (!pubImported.ok) {
      expect(pubImported.error.code).toBe("forbidden");
    }

    // 3. Variation draft & custom recipe creation with adaptedFrom attribution
    const draft = await app.getVariationDraft("upstream-1");
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(draft.data.source).toBe("custom");
    expect(draft.data.sourceRecipeId).toBe("upstream-1");
    expect(draft.data.adaptedFrom).toEqual({
      id: "upstream-1",
      title: "Classic Tomato Soup",
    });

    const variation = await app.createRecipe("custom", {
      ...validRecipePayload,
      title: "Spicy Tomato Soup",
      sourceRecipeId: "upstream-1",
    });
    expect(variation.ok).toBe(true);
    if (!variation.ok) return;
    expect(variation.data.adaptedFrom).toEqual({
      id: "upstream-1",
      title: "Classic Tomato Soup",
    });

    // 4. Publishing custom recipe requires @username
    const pubNoUsername = await app.setRecipePublished(variation.data.id, true);
    expect(pubNoUsername.ok).toBe(false);
    if (!pubNoUsername.ok) {
      expect(pubNoUsername.error.code).toBe("validation_error");
      expect(pubNoUsername.error.fieldErrors?.username).toBeDefined();
    }

    // Claim @username and publish
    await app.updateProfile({ username: "oauth_chef" });
    const pubOk = await app.setRecipePublished(variation.data.id, true);
    expect(pubOk.ok).toBe(true);
    if (!pubOk.ok) return;
    expect(pubOk.data.isPublic).toBe(true);

    // Pin to Top 3, then unpublish -> cascades out of Top 3
    await app.setTopRecipePinned(variation.data.id, true);
    let profile = await app.getProfile();
    expect(profile.ok && profile.data.topRecipeIds).toEqual([variation.data.id]);

    await app.setRecipePublished(variation.data.id, false);
    profile = await app.getProfile();
    expect(profile.ok && profile.data.topRecipeIds).toEqual([]);

    // Re-publish, re-pin, then delete -> cascades out of Top 3
    await app.setRecipePublished(variation.data.id, true);
    await app.setTopRecipePinned(variation.data.id, true);
    const delRes = await app.deleteCookbookRecipe(variation.data.id);
    expect(delRes.ok).toBe(true);
    profile = await app.getProfile();
    expect(profile.ok && profile.data.topRecipeIds).toEqual([]);
    expect(store.recipes.some((r) => r.id === variation.data.id)).toBe(false);
  });

  it("rejects invalid recipe payloads with Zod fieldErrors and enforces recipe ownership", async () => {
    const { app } = createTestHarness([
      makeRecipe({ id: "other-pub", ownerId: "other-user", isPublic: true }),
    ]);

    await app.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });

    const invalid = await app.createRecipe("custom", {
      title: "",
      servings: 0,
      ingredients: [],
      instructions: [],
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.error.code).toBe("validation_error");
      expect(invalid.error.fieldErrors?.title).toBeDefined();
    }

    const forbiddenUpdate = await app.updateCookbookRecipe(
      "other-pub",
      validRecipePayload,
    );
    expect(forbiddenUpdate.ok).toBe(false);
    if (!forbiddenUpdate.ok) {
      expect(forbiddenUpdate.error.code).toBe("forbidden");
    }
  });
});

describe("CookBookApp contract suite — Slice 3: Meal Planner, Nutrition Goals & Grocery List", () => {
  it("validates Meal Planner and Nutrition Goal inputs and prevents scheduling private recipes of other users", async () => {
    const publicDish = makeRecipe({
      id: "pub-dish",
      ownerId: "curator-1",
      servings: 2,
      ingredients: [
        { name: "Olive Oil", amount: 2, unit: "tbsp" },
        { name: "Garlic", amount: 4, unit: "cloves" },
      ],
    });
    const otherPrivate = makeRecipe({
      id: "other-priv",
      ownerId: "other-user",
      isPublic: false,
    });
    const { app } = createTestHarness([publicDish, otherPrivate]);

    await app.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });

    const badMeal = await app.scheduleMeal({
      planDates: ["invalid-date"],
      mealSlot: "dinner",
      recipeId: "pub-dish",
      servingsMultiplier: 1,
    });
    expect(badMeal.ok).toBe(false);
    if (!badMeal.ok) {
      expect(badMeal.error.code).toBe("validation_error");
    }

    const privateSchedule = await app.scheduleMeal({
      planDates: ["2026-04-10"],
      mealSlot: "dinner",
      recipeId: "other-priv",
      servingsMultiplier: 1,
    });
    expect(privateSchedule.ok).toBe(false);
    if (!privateSchedule.ok) {
      expect(privateSchedule.error.code).toBe("not_found");
    }

    const scheduled = await app.scheduleMeal({
      planDates: ["2026-04-10", "2026-04-11"],
      mealSlot: "dinner",
      recipeId: "pub-dish",
      servingsMultiplier: 1.5,
    });
    expect(scheduled.ok).toBe(true);
    if (!scheduled.ok) return;
    expect(scheduled.data).toHaveLength(2);

    const updatedMeal = await app.updatePlannedMeal(scheduled.data[0].id, {
      servingsMultiplier: 2,
    });
    expect(updatedMeal.ok).toBe(true);
    if (updatedMeal.ok) {
      expect(updatedMeal.data.servingsMultiplier).toBe(2);
    }

    const badGoal = await app.upsertNutritionGoal({
      calories: -100,
      proteinG: 120,
      carbsG: 200,
      fatG: 60,
      sugarG: 30,
    });
    expect(badGoal.ok).toBe(false);
    if (!badGoal.ok) {
      expect(badGoal.error.code).toBe("validation_error");
    }

    const goal = await app.upsertNutritionGoal({
      calories: 2000,
      proteinG: 140,
      carbsG: 220,
      fatG: 65,
      sugarG: 40,
    });
    expect(goal.ok).toBe(true);
    expect(await app.getNutritionGoal()).toMatchObject({
      ok: true,
      data: { calories: 2000 },
    });
  });

  it("scales and aggregates Grocery List ingredients across manual, recipe, and meal_plan modes", async () => {
    const pasta = makeRecipe({
      id: "pasta-1",
      ownerId: "curator-1",
      servings: 2,
      ingredients: [
        { name: "Garlic", amount: 2, unit: "cloves" },
        { name: "Spaghetti", amount: 200, unit: "grams" },
      ],
    });
    const { app } = createTestHarness([pasta]);

    await app.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });

    // Invalid grocery payload -> validation_error
    const badGrocery = await app.addToGroceryList({
      mode: "manual",
      name: "",
    });
    expect(badGrocery.ok).toBe(false);
    if (!badGrocery.ok) {
      expect(badGrocery.error.code).toBe("validation_error");
    }

    // Add manual garlic (1 clove)
    const manualRes = await app.addToGroceryList({
      mode: "manual",
      name: "Garlic",
      amount: 1,
      unit: "clove",
    });
    expect(manualRes.ok).toBe(true);

    // Add recipe scaled to 4 servings (2x -> 4 cloves garlic, 400 g spaghetti)
    const recipeRes = await app.addToGroceryList({
      mode: "recipe",
      recipeId: "pasta-1",
      targetServings: 4,
    });
    expect(recipeRes.ok).toBe(true);
    if (!recipeRes.ok) return;

    const garlicItem = recipeRes.data.items.find(
      (i) => i.name.toLowerCase() === "garlic",
    );
    const spaghettiItem = recipeRes.data.items.find(
      (i) => i.name.toLowerCase() === "spaghetti",
    );
    expect(garlicItem?.amount).toBe(5); // 1 + 4 cloves merged
    expect(spaghettiItem?.amount).toBe(400);
    expect(spaghettiItem?.unit).toBe("g");

    // Schedule meal and aggregate from meal plan
    await app.scheduleMeal({
      planDates: ["2026-04-12"],
      mealSlot: "lunch",
      recipeId: "pasta-1",
      servingsMultiplier: 1,
    });
    const planRes = await app.addToGroceryList({
      mode: "meal_plan",
      startDate: "2026-04-12",
      endDate: "2026-04-12",
    });
    expect(planRes.ok).toBe(true);
    if (planRes.ok) {
      expect(planRes.data.mealCount).toBe(1);
      const updatedGarlic = planRes.data.items.find(
        (i) => i.name.toLowerCase() === "garlic",
      );
      expect(updatedGarlic?.amount).toBe(6); // 5 + 1 clove (1 serving of 2-serving recipe)
    }

    // Check and clear checked
    if (spaghettiItem) {
      await app.setGroceryItemChecked(spaghettiItem.id, true);
      const cleared = await app.clearCheckedGroceryItems();
      expect(cleared).toEqual({ ok: true, data: { deletedCount: 1 } });
    }
  });
});

describe("CookBookApp contract suite — Slice 4: Notes, Cook Logs, Feed, Likes & Comments", () => {
  it("validates Private Notes and Cook Logs and scopes them to visible recipes", async () => {
    const pub = makeRecipe({ id: "pub-1", ownerId: "curator-1", isPublic: true });
    const otherPriv = makeRecipe({
      id: "priv-other",
      ownerId: "other-user",
      isPublic: false,
    });
    const { app } = createTestHarness([pub, otherPriv]);

    await app.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });

    const hiddenNote = await app.upsertRecipeNote("priv-other", {
      note: "Secret",
    });
    expect(hiddenNote.ok).toBe(false);
    if (!hiddenNote.ok) {
      expect(hiddenNote.error.code).toBe("not_found");
    }

    const tooLongNote = await app.upsertRecipeNote("pub-1", {
      note: "x".repeat(2001),
    });
    expect(tooLongNote.ok).toBe(false);
    if (!tooLongNote.ok) {
      expect(tooLongNote.error.code).toBe("validation_error");
      expect(tooLongNote.error.fieldErrors?.note).toBeDefined();
    }

    const savedNote = await app.upsertRecipeNote("pub-1", {
      note: "  Add extra lemon zest  ",
    });
    expect(savedNote.ok).toBe(true);
    if (savedNote.ok) {
      expect(savedNote.data.note).toBe("Add extra lemon zest");
    }

    const badLog = await app.createCookLog("pub-1", { cookedAt: "not-a-date" });
    expect(badLog.ok).toBe(false);
    if (!badLog.ok) {
      expect(badLog.error.code).toBe("validation_error");
    }

    const log = await app.createCookLog("pub-1", {
      cookedAt: "2026-04-01T18:00:00.000Z",
      note: "Great texture",
    });
    expect(log.ok).toBe(true);
    if (!log.ok) return;

    const updatedLog = await app.updateCookLog("pub-1", log.data.id, {
      note: "Even better next day",
    });
    expect(updatedLog.ok).toBe(true);
    if (updatedLog.ok) {
      expect(updatedLog.data.note).toBe("Even better next day");
    }

    const logs = await app.listCookLogs("pub-1");
    expect(logs.ok && logs.data).toHaveLength(1);

    await app.deleteCookLog("pub-1", log.data.id);
    await app.deleteRecipeNote("pub-1");
    expect(await app.getRecipeNote("pub-1")).toEqual({ ok: true, data: null });
  });

  it("redacts Feed recipes, toggles likes via setRecipeLiked, and gates comments on @username and body validation", async () => {
    const communityRecipe = makeRecipe({
      id: "feed-1",
      ownerId: "creator-1",
      source: "custom",
      isPublic: true,
      isFavorite: true,
    });
    const { app, store } = createTestHarness([communityRecipe]);

    // Creator account
    store.accountsById.set("creator-1", {
      profile: {
        id: "creator-1",
        email: "creator@example.com",
        displayName: "Creator",
        username: "creator",
        bio: null,
        socialLinks: {},
        topRecipeIds: [],
        avatarUrl: null,
        dietaryPreferences: [],
      },
      passwordHash: null,
    });
    store.userIdByUsername.set("creator", "creator-1");

    // Feed redacts ownerId & isFavorite even for anonymous viewers
    const feed = await app.queryFeedRecipes({ sort: "newest" });
    expect(feed.ok).toBe(true);
    if (feed.ok) {
      expect(feed.data.items).toHaveLength(1);
      expect(feed.data.items[0].recipe.ownerId).toBeNull();
      expect(feed.data.items[0].recipe.isFavorite).toBeUndefined();
      expect(feed.data.items[0].likedByMe).toBe(false);
    }

    // OAuth user without username cannot comment
    await app.exchangeOAuthCode("valid-oauth-code");

    const liked = await app.setRecipeLiked("feed-1", true);
    expect(liked.ok).toBe(true);
    if (liked.ok) {
      expect(liked.data.likeCount).toBe(1);
      expect(liked.data.likedByMe).toBe(true);
    }

    const noUsernameComment = await app.createRecipeComment("feed-1", {
      body: "Looks delicious!",
    });
    expect(noUsernameComment.ok).toBe(false);
    if (!noUsernameComment.ok) {
      expect(noUsernameComment.error.code).toBe("forbidden");
    }

    await app.updateProfile({ username: "oauth_chef" });

    const emptyComment = await app.createRecipeComment("feed-1", {
      body: "   ",
    });
    expect(emptyComment.ok).toBe(false);
    if (!emptyComment.ok) {
      expect(emptyComment.error.code).toBe("validation_error");
      expect(emptyComment.error.fieldErrors?.body).toBeDefined();
    }

    const comment = await app.createRecipeComment("feed-1", {
      body: "Looks delicious!",
    });
    expect(comment.ok).toBe(true);
    if (!comment.ok) return;

    const unliked = await app.setRecipeLiked("feed-1", false);
    expect(unliked.ok).toBe(true);
    if (unliked.ok) {
      expect(unliked.data.likeCount).toBe(0);
      expect(unliked.data.likedByMe).toBe(false);
    }

    await app.deleteRecipeComment("feed-1", comment.data.id);
    const comments = await app.listRecipeComments("feed-1");
    expect(comments).toEqual({ ok: true, data: [] });
  });
});

describe("CookBookApp contract suite — Slice 5: Per-request resolution & cookie capture", () => {
  it("resolves PersistencePort once in createCookBookRouteContext and captures session cookie mutations", async () => {
    const uniqueEmail = `route-ctx-${Date.now()}@example.com`;
    const uniqueUsername = `route_ctx_${Date.now().toString().slice(-6)}`;
    let cookieReadCount = 0;

    const fakeRequest = {
      url: "https://cookbook.example.com/api/auth/signup",
      headers: new Headers(),
      cookies: {
        getAll() {
          cookieReadCount += 1;
          return [];
        },
      },
    } as unknown as Request;

    const ctx = await createCookBookRouteContext(fakeRequest);
    const signup = await ctx.app.signUpWithEmail({
      email: uniqueEmail,
      password: "Password123!",
      displayName: "Route Chef",
      username: uniqueUsername,
    });
    expect(signup.ok).toBe(true);

    // Subsequent calls in the same route context see the updated session without re-reading request cookies
    const session = await ctx.app.getSession();
    expect(session?.user.email).toBe(uniqueEmail);
    expect(cookieReadCount).toBe(1);

    const response = ctx.applyCookies(NextResponse.json({ ok: true }));
    expect(response.headers.get("Cache-Control")).toBe(
      "private, no-cache, no-store, must-revalidate",
    );
    const setCookie = response.cookies.get(SESSION_COOKIE_NAME);
    expect(setCookie?.value).toBeTruthy();
    expect(setCookie?.httpOnly).toBe(true);
    expect(setCookie?.secure).toBe(true);

    // Sign out clears the cookie
    await ctx.app.signOut();
    const logoutResponse = ctx.applyCookies(NextResponse.json({ ok: true }));
    const clearedCookie = logoutResponse.cookies.get(SESSION_COOKIE_NAME);
    expect(clearedCookie?.value).toBe("");
    expect(clearedCookie?.maxAge).toBe(0);
  });

  it("exposes React.cache-memoized getCookBookApp()", async () => {
    const app = await getCookBookApp();
    const health = await app.checkHealth();
    expect(health.adapter).toBe("in-memory");
    expect(health.status).toBe("ready");
  });
});
