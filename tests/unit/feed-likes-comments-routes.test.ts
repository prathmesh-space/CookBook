import { describe, expect, it } from "vitest";
import { NextResponse } from "next/server";
import { createFeedGetHandler } from "@/app/api/feed/route";
import { createRecipeLikesHandlers } from "@/app/api/recipes/[id]/likes/route";
import { createRecipeCommentsHandlers } from "@/app/api/recipes/[id]/comments/route";
import { createRecipeCommentItemHandlers } from "@/app/api/recipes/[id]/comments/[commentId]/route";
import {
  createCookBookApp,
  type CookBookApp,
  type CookBookRouteContext,
} from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";

function createTestApp(store: ReturnType<typeof createInMemoryStore>): CookBookApp {
  return createCookBookApp(createInMemoryPersistenceAdapter({ store }));
}

function wrapContext(app: CookBookApp) {
  return async (): Promise<CookBookRouteContext> => ({
    app,
    applyCookies: (response: NextResponse) => response,
  });
}

describe("Feed, likes, and comments API route handlers", () => {
  it("GET /api/feed returns published community recipes with sort support", async () => {
    const store = createInMemoryStore();
    const alice = createTestApp(store);
    await alice.signUpWithEmail({
      email: "alice@example.com",
      password: "Password123!",
      displayName: "Chef Alice",
      username: "chef_alice",
    });

    const pub = await alice.createRecipe("custom", {
      title: "Feed Pancakes",
      servings: 2,
      ingredients: [{ name: "Flour", amount: 1, unit: "cup" }],
      instructions: [{ stepNumber: 1, text: "Mix and cook." }],
    });
    if (!pub.ok) throw new Error("Failed to create recipe");
    await alice.setRecipePublished(pub.data.id, true);

    const priv = await alice.createRecipe("custom", {
      title: "Private Pancakes",
      servings: 2,
      ingredients: [{ name: "Flour", amount: 1, unit: "cup" }],
      instructions: [{ stepNumber: 1, text: "Mix and cook." }],
    });
    expect(priv.ok).toBe(true);

    const guest = createTestApp(store);
    const GET = createFeedGetHandler(wrapContext(guest));
    const res = await GET(new Request("http://localhost/api/feed?sort=most_liked"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      items: Array<{ recipe: { title: string }; creator: { username: string } }>;
      sort: string;
    };
    expect(body.sort).toBe("most_liked");
    expect(body.items.map((i) => i.recipe.title)).toEqual(["Feed Pancakes"]);
    expect(body.items[0].creator.username).toBe("chef_alice");
  });

  it("enforces auth and public-only checks on /api/recipes/[id]/likes", async () => {
    const store = createInMemoryStore();
    const alice = createTestApp(store);
    const bob = createTestApp(store);
    const guest = createTestApp(store);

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

    const rec = await alice.createRecipe("custom", {
      title: "Berry Bowl",
      servings: 1,
      ingredients: [{ name: "Berries", amount: 1, unit: "cup" }],
      instructions: [{ stepNumber: 1, text: "Serve fresh." }],
    });
    if (!rec.ok) throw new Error("Failed to create recipe");

    const bobLikes = createRecipeLikesHandlers(wrapContext(bob));
    const guestLikes = createRecipeLikesHandlers(wrapContext(guest));
    const params = Promise.resolve({ id: rec.data.id });

    // Private recipe rejected
    const privRes = await bobLikes.POST(
      new Request(`http://localhost/api/recipes/${rec.data.id}/likes`, {
        method: "POST",
      }),
      { params },
    );
    expect(privRes.status).toBe(404);

    await alice.setRecipePublished(rec.data.id, true);

    // Guest POST rejected
    const guestPost = await guestLikes.POST(
      new Request(`http://localhost/api/recipes/${rec.data.id}/likes`, {
        method: "POST",
      }),
      { params },
    );
    expect(guestPost.status).toBe(401);

    // Bob likes
    const bobPost = await bobLikes.POST(
      new Request(`http://localhost/api/recipes/${rec.data.id}/likes`, {
        method: "POST",
      }),
      { params },
    );
    expect(bobPost.status).toBe(200);
    const likedBody = (await bobPost.json()) as {
      likeCount: number;
      likedByMe: boolean;
      likedBy: Array<{ username: string }>;
    };
    expect(likedBody.likeCount).toBe(1);
    expect(likedBody.likedByMe).toBe(true);
    expect(likedBody.likedBy[0].username).toBe("chef_bob");

    // Guest can GET likes
    const guestGet = await guestLikes.GET(
      new Request(`http://localhost/api/recipes/${rec.data.id}/likes`),
      { params },
    );
    expect(guestGet.status).toBe(200);

    // Bob unlikes
    const bobDelete = await bobLikes.DELETE(
      new Request(`http://localhost/api/recipes/${rec.data.id}/likes`, {
        method: "DELETE",
      }),
      { params },
    );
    expect(bobDelete.status).toBe(200);
    const unlikedBody = (await bobDelete.json()) as {
      likeCount: number;
      likedByMe: boolean;
    };
    expect(unlikedBody.likeCount).toBe(0);
    expect(unlikedBody.likedByMe).toBe(false);
  });

  it("enforces public-only, validation, and ownership on /api/recipes/[id]/comments", async () => {
    const store = createInMemoryStore();
    const owner = createTestApp(store);
    const commenter = createTestApp(store);
    const bystander = createTestApp(store);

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

    const rec = await owner.createRecipe("custom", {
      title: "Herb Focaccia",
      servings: 6,
      ingredients: [{ name: "Flour", amount: 3, unit: "cups" }],
      instructions: [{ stepNumber: 1, text: "Bake." }],
    });
    if (!rec.ok) throw new Error("Failed to create recipe");
    await owner.setRecipePublished(rec.data.id, true);

    const commenterCollection = createRecipeCommentsHandlers(
      wrapContext(commenter),
    );
    const commenterItem = createRecipeCommentItemHandlers(
      wrapContext(commenter),
    );
    const bystanderItem = createRecipeCommentItemHandlers(
      wrapContext(bystander),
    );
    const ownerItem = createRecipeCommentItemHandlers(wrapContext(owner));

    const postRes = await commenterCollection.POST(
      new Request(`http://localhost/api/recipes/${rec.data.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: "Crispy crust!" }),
      }),
      { params: Promise.resolve({ id: rec.data.id }) },
    );
    expect(postRes.status).toBe(201);
    const created = (await postRes.json()) as {
      comment: { id: string; body: string };
    };
    expect(created.comment.body).toBe("Crispy crust!");

    // Bystander cannot delete
    const bystanderDel = await bystanderItem.DELETE(
      new Request(
        `http://localhost/api/recipes/${rec.data.id}/comments/${created.comment.id}`,
        { method: "DELETE" },
      ),
      {
        params: Promise.resolve({
          id: rec.data.id,
          commentId: created.comment.id,
        }),
      },
    );
    expect(bystanderDel.status).toBe(403);

    // Commenter can edit
    const editRes = await commenterItem.PATCH(
      new Request(
        `http://localhost/api/recipes/${rec.data.id}/comments/${created.comment.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: "So crispy!" }),
        },
      ),
      {
        params: Promise.resolve({
          id: rec.data.id,
          commentId: created.comment.id,
        }),
      },
    );
    expect(editRes.status).toBe(200);
    const edited = (await editRes.json()) as { comment: { body: string } };
    expect(edited.comment.body).toBe("So crispy!");

    // Recipe owner can moderate/delete
    const ownerDel = await ownerItem.DELETE(
      new Request(
        `http://localhost/api/recipes/${rec.data.id}/comments/${created.comment.id}`,
        { method: "DELETE" },
      ),
      {
        params: Promise.resolve({
          id: rec.data.id,
          commentId: created.comment.id,
        }),
      },
    );
    expect(ownerDel.status).toBe(200);
  });
});
