import { describe, expect, it } from "vitest";
import {
  createInMemoryAppBackend,
  createInMemoryStore,
} from "@/lib/backend/in-memory";

describe("Feed, likes, and comments backend", () => {
  it("queries user-generated published recipes on the feed with newest and most_liked sorting", async () => {
    const store = createInMemoryStore();
    const creatorA = createInMemoryAppBackend({ store });
    const creatorB = createInMemoryAppBackend({ store });

    await creatorA.signUpWithEmail({
      email: "alice@example.com",
      password: "Password123!",
      displayName: "Chef Alice",
      username: "chef_alice",
    });
    await creatorB.signUpWithEmail({
      email: "bob@example.com",
      password: "Password123!",
      displayName: "Chef Bob",
      username: "chef_bob",
    });

    const alicePrivate = await creatorA.createCustomRecipe({
      title: "Alice Secret Soup",
      servings: 2,
      ingredients: [{ name: "Water", amount: 2, unit: "cups" }],
      instructions: [{ stepNumber: 1, text: "Boil water." }],
    });
    expect(alicePrivate.ok).toBe(true);

    const alicePublic = await creatorA.createCustomRecipe({
      title: "Alice Sourdough Toast",
      servings: 2,
      ingredients: [{ name: "Sourdough", amount: 2, unit: "slices" }],
      instructions: [{ stepNumber: 1, text: "Toast bread." }],
    });
    expect(alicePublic.ok).toBe(true);
    if (!alicePublic.ok) return;
    await creatorA.setRecipePublished(alicePublic.data.id, true);

    const bobPublic = await creatorB.createAiRecipe({
      title: "Bob Spicy Noodles",
      servings: 2,
      ingredients: [{ name: "Noodles", amount: 200, unit: "g" }],
      instructions: [{ stepNumber: 1, text: "Cook noodles." }],
    });
    expect(bobPublic.ok).toBe(true);
    if (!bobPublic.ok) return;
    await creatorB.setRecipePublished(bobPublic.data.id, true);

    // Like Alice's recipe twice (by Bob and Alice) so it has more likes than Bob's
    await creatorB.likeRecipe(alicePublic.data.id);
    await creatorA.likeRecipe(alicePublic.data.id);

    const guest = createInMemoryAppBackend({ store });
    const newestFeed = await guest.queryFeedRecipes({ sort: "newest" });
    expect(newestFeed.ok).toBe(true);
    if (!newestFeed.ok) return;

    const titles = newestFeed.data.items.map((item) => item.recipe.title);
    expect(titles).toContain("Alice Sourdough Toast");
    expect(titles).toContain("Bob Spicy Noodles");
    expect(titles).not.toContain("Alice Secret Soup");
    // Curated catalog recipes must never appear in the social Feed
    expect(
      newestFeed.data.items.every((item) => item.recipe.source !== "curated"),
    ).toBe(true);
    expect(
      newestFeed.data.items.every((item) => item.recipe.ownerId === null),
    ).toBe(true);

    const mostLikedFeed = await guest.queryFeedRecipes({ sort: "most_liked" });
    expect(mostLikedFeed.ok).toBe(true);
    if (!mostLikedFeed.ok) return;
    expect(mostLikedFeed.data.items[0].recipe.id).toBe(alicePublic.data.id);
    expect(mostLikedFeed.data.items[0].likeCount).toBe(2);
    expect(mostLikedFeed.data.items[0].creator.username).toBe("chef_alice");
  });

  it("enforces public-only likes, idempotency, Liked by list, and live totalLikesReceived on PublicProfile", async () => {
    const store = createInMemoryStore();
    const alice = createInMemoryAppBackend({ store });
    const bob = createInMemoryAppBackend({ store });
    const guest = createInMemoryAppBackend({ store });

    await alice.signUpWithEmail({
      email: "alice@example.com",
      password: "Password123!",
      displayName: "Chef Alice",
      username: "chef_alice",
    });
    await bob.signUpWithEmail({
      email: "bob@example.com",
      password: "Password123!",
      displayName: "Chef Bob",
      username: "chef_bob",
    });

    const privateRecipe = await alice.createCustomRecipe({
      title: "Private Tart",
      servings: 4,
      ingredients: [{ name: "Flour", amount: 1, unit: "cup" }],
      instructions: [{ stepNumber: 1, text: "Bake tart." }],
    });
    expect(privateRecipe.ok).toBe(true);
    if (!privateRecipe.ok) return;

    // Cannot like or read likes of a private recipe
    const privateLikeAttempt = await bob.likeRecipe(privateRecipe.data.id);
    expect(privateLikeAttempt.ok).toBe(false);
    if (!privateLikeAttempt.ok) {
      expect(privateLikeAttempt.error.code).toBe("not_found");
    }

    const privateLikesRead = await guest.getRecipeLikes(privateRecipe.data.id);
    expect(privateLikesRead.ok).toBe(false);

    // Publish recipe and test likes
    await alice.setRecipePublished(privateRecipe.data.id, true);

    const guestLikeAttempt = await guest.likeRecipe(privateRecipe.data.id);
    expect(guestLikeAttempt.ok).toBe(false);
    if (!guestLikeAttempt.ok) {
      expect(guestLikeAttempt.error.code).toBe("unauthorized");
    }

    const bobLike1 = await bob.likeRecipe(privateRecipe.data.id);
    const bobLike2 = await bob.likeRecipe(privateRecipe.data.id);
    expect(bobLike1.ok).toBe(true);
    expect(bobLike2.ok).toBe(true);
    if (!bobLike2.ok) return;
    expect(bobLike2.data.likeCount).toBe(1);
    expect(bobLike2.data.likedByMe).toBe(true);
    expect(bobLike2.data.likedBy.map((u) => u.username)).toEqual(["chef_bob"]);

    const aliceProfile = await guest.getPublicProfileByUsername("chef_alice");
    expect(aliceProfile.ok).toBe(true);
    if (aliceProfile.ok) {
      expect(aliceProfile.data.stats.likesReceivedCount).toBe(1);
    }

    const bobUnlike = await bob.unlikeRecipe(privateRecipe.data.id);
    expect(bobUnlike.ok).toBe(true);
    if (bobUnlike.ok) {
      expect(bobUnlike.data.likeCount).toBe(0);
      expect(bobUnlike.data.likedByMe).toBe(false);
      expect(bobUnlike.data.likedBy).toEqual([]);
    }

    const aliceProfileAfter = await guest.getPublicProfileByUsername("chef_alice");
    expect(aliceProfileAfter.ok).toBe(true);
    if (aliceProfileAfter.ok) {
      expect(aliceProfileAfter.data.stats.likesReceivedCount).toBe(0);
    }
  });

  it("enforces public-only comments, required username, 500-char limit, author edit, and author-or-owner delete", async () => {
    const store = createInMemoryStore();
    const owner = createInMemoryAppBackend({ store });
    const commenter = createInMemoryAppBackend({ store });
    const bystander = createInMemoryAppBackend({ store });

    await owner.signUpWithEmail({
      email: "owner@example.com",
      password: "Password123!",
      displayName: "Owner",
      username: "recipe_owner",
    });
    await commenter.signUpWithEmail({
      email: "commenter@example.com",
      password: "Password123!",
      displayName: "Commenter",
      username: "commenter_one",
    });
    await bystander.signUpWithEmail({
      email: "bystander@example.com",
      password: "Password123!",
      displayName: "Bystander",
      username: "bystander_two",
    });

    const recipeRes = await owner.createCustomRecipe({
      title: "Lemon Pasta",
      servings: 2,
      ingredients: [{ name: "Pasta", amount: 200, unit: "g" }],
      instructions: [{ stepNumber: 1, text: "Boil pasta." }],
    });
    expect(recipeRes.ok).toBe(true);
    if (!recipeRes.ok) return;

    // Rejects private recipe
    const privateComment = await commenter.createRecipeComment(
      recipeRes.data.id,
      { body: "Looks great!" },
    );
    expect(privateComment.ok).toBe(false);
    if (!privateComment.ok) {
      expect(privateComment.error.code).toBe("not_found");
    }

    await owner.setRecipePublished(recipeRes.data.id, true);

    // Rejects user without username (simulated OAuth user before onboarding)
    const noUsernameUser = createInMemoryAppBackend({
      store,
      session: {
        user: {
          id: "oauth-user-no-username",
          email: "nousername@example.com",
          displayName: "OAuth Cook",
          username: null,
          avatarUrl: null,
          dietaryPreferences: [],
        },
      },
    });
    const noUsernameAttempt = await noUsernameUser.createRecipeComment(
      recipeRes.data.id,
      { body: "Hi!" },
    );
    expect(noUsernameAttempt.ok).toBe(false);
    if (!noUsernameAttempt.ok) {
      expect(noUsernameAttempt.error.code).toBe("forbidden");
    }

    // Rejects > 500 chars
    const tooLong = await commenter.createRecipeComment(recipeRes.data.id, {
      body: "a".repeat(501),
    });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) {
      expect(tooLong.error.code).toBe("validation_error");
    }

    // Valid comment
    const created = await commenter.createRecipeComment(recipeRes.data.id, {
      body: "Delicious with extra zest!",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.username).toBe("commenter_one");

    // Bystander cannot edit or delete
    const bystanderEdit = await bystander.updateRecipeComment(
      recipeRes.data.id,
      created.data.id,
      { body: "Hacked" },
    );
    expect(bystanderEdit.ok).toBe(false);
    if (!bystanderEdit.ok) {
      expect(bystanderEdit.error.code).toBe("forbidden");
    }

    const bystanderDelete = await bystander.deleteRecipeComment(
      recipeRes.data.id,
      created.data.id,
    );
    expect(bystanderDelete.ok).toBe(false);
    if (!bystanderDelete.ok) {
      expect(bystanderDelete.error.code).toBe("forbidden");
    }

    // Author can edit
    const authorEdit = await commenter.updateRecipeComment(
      recipeRes.data.id,
      created.data.id,
      { body: "Updated: amazing!" },
    );
    expect(authorEdit.ok).toBe(true);
    if (authorEdit.ok) {
      expect(authorEdit.data.body).toBe("Updated: amazing!");
    }

    // Recipe owner can moderate/delete someone else's comment
    const ownerDelete = await owner.deleteRecipeComment(
      recipeRes.data.id,
      created.data.id,
    );
    expect(ownerDelete.ok).toBe(true);

    const listAfter = await owner.listRecipeComments(recipeRes.data.id);
    expect(listAfter.ok).toBe(true);
    if (listAfter.ok) {
      expect(listAfter.data).toEqual([]);
    }
  });
});
