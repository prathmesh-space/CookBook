import { describe, expect, it } from "vitest";
import {
  buildLoginRedirectUrl,
  getAuthErrorMessage,
  getAuthPromptForPath,
  isPersonalWorkspacePath,
  sanitizeNextPath,
} from "@/lib/auth/routes";
import {
  isReservedUsername,
  isSafeAvatarUrl,
  normalizeEmail,
  profileUpdateSchema,
  signInSchema,
  signUpSchema,
  usernameSchema,
} from "@/lib/auth/validation";

describe("Auth validation schemas", () => {
  it("validates and trims sign-up inputs including username", () => {
    const parsed = signUpSchema.safeParse({
      displayName: "  Chef Ada  ",
      username: "  Chef_Ada-1  ",
      email: "  Ada@Example.COM ",
      password: "secure-password-123",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        displayName: "Chef Ada",
        username: "chef_ada-1",
        email: "ada@example.com",
        password: "secure-password-123",
      });
    }
  });

  it("rejects invalid sign-up inputs with descriptive errors", () => {
    const parsed = signUpSchema.safeParse({
      displayName: "A",
      username: "ab",
      email: "not-an-email",
      password: "short",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      expect(fields.displayName?.length).toBeGreaterThan(0);
      expect(fields.username?.length).toBeGreaterThan(0);
      expect(fields.email?.length).toBeGreaterThan(0);
      expect(fields.password?.length).toBeGreaterThan(0);
    }
  });

  it("enforces username format, length, and reserved slug rules", () => {
    expect(usernameSchema.safeParse("ada_lovelace-99").success).toBe(true);
    expect(usernameSchema.safeParse("0chef_ada").success).toBe(true);
    expect(usernameSchema.safeParse("_chefada").success).toBe(false);
    expect(usernameSchema.safeParse("-chefada").success).toBe(false);
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("a".repeat(31)).success).toBe(false);
    expect(usernameSchema.safeParse("chef.ada").success).toBe(false);
    expect(usernameSchema.safeParse("@chefada").success).toBe(false);
    expect(usernameSchema.safeParse("admin").success).toBe(false);
    expect(usernameSchema.safeParse("profile").success).toBe(false);
    expect(usernameSchema.safeParse("API").success).toBe(false);
    expect(isReservedUsername("cookbook")).toBe(true);
    expect(isReservedUsername("chef_ada")).toBe(false);
  });

  it("normalizes email and validates sign-in inputs", () => {
    expect(normalizeEmail("  Chef.Ada@Example.COM ")).toBe(
      "chef.ada@example.com",
    );

    const parsed = signInSchema.safeParse({
      email: "  Chef@Example.com ",
      password: "any-non-empty-password",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.email).toBe("chef@example.com");
    }
  });

  it("validates profile update payloads and trims dietary preferences", () => {
    const parsed = profileUpdateSchema.safeParse({
      displayName: "  Chef Grace  ",
      dietaryPreferences: ["  vegetarian ", "", "gluten-free"],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        displayName: "Chef Grace",
        dietaryPreferences: ["vegetarian", "gluten-free"],
      });
    }

    const badAvatar = profileUpdateSchema.safeParse({
      avatarUrl: "javascript:alert(1)",
    });
    expect(badAvatar.success).toBe(false);

    expect(isSafeAvatarUrl("/api/recipe-images/u-1/avatar.png")).toBe(true);
    expect(isSafeAvatarUrl("https://cdn.example.com/avatar.webp")).toBe(true);
    expect(isSafeAvatarUrl("//evil.example/avatar.png")).toBe(false);
    expect(isSafeAvatarUrl("/api/recipe-images/../secret.png")).toBe(false);

    const localAvatar = profileUpdateSchema.safeParse({
      avatarUrl: "/api/recipe-images/u-1/avatar.png",
    });
    expect(localAvatar.success).toBe(true);
    if (localAvatar.success) {
      expect(localAvatar.data.avatarUrl).toBe(
        "/api/recipe-images/u-1/avatar.png",
      );
    }

    const clearedAvatar = profileUpdateSchema.safeParse({
      avatarUrl: "   ",
    });
    expect(clearedAvatar.success).toBe(true);
    if (clearedAvatar.success) {
      expect(clearedAvatar.data.avatarUrl).toBeNull();
    }
  });

  it("validates username, bio (max 280), typed socialLinks, and topRecipeIds (max 3) in profile updates", () => {
    const valid = profileUpdateSchema.safeParse({
      username: "  Ada_Cooks ",
      bio: "  Sourdough and weeknight pasta.  ",
      socialLinks: {
        website: "https://ada.example.com",
        instagram: "https://instagram.com/adacooks",
        youtube: "",
        tiktok: null,
      },
      topRecipeIds: ["r-1", "r-2", "r-3"],
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.username).toBe("ada_cooks");
      expect(valid.data.bio).toBe("Sourdough and weeknight pasta.");
      expect(valid.data.socialLinks).toEqual({
        website: "https://ada.example.com",
        instagram: "https://instagram.com/adacooks",
        youtube: null,
        tiktok: null,
      });
      expect(valid.data.topRecipeIds).toEqual(["r-1", "r-2", "r-3"]);
    }

    const tooLongBio = profileUpdateSchema.safeParse({
      bio: "x".repeat(281),
    });
    expect(tooLongBio.success).toBe(false);

    const badSocial = profileUpdateSchema.safeParse({
      socialLinks: { website: "javascript:alert(1)" },
    });
    expect(badSocial.success).toBe(false);

    const tooManyTop = profileUpdateSchema.safeParse({
      topRecipeIds: ["r-1", "r-2", "r-3", "r-4"],
    });
    expect(tooManyTop.success).toBe(false);
  });
});

describe("Auth route guards & safe redirects", () => {
  it("distinguishes personal workspace routes from public routes", () => {
    expect(isPersonalWorkspacePath("/cookbook")).toBe(true);
    expect(isPersonalWorkspacePath("/cookbook/123")).toBe(true);
    expect(isPersonalWorkspacePath("/ai-chef")).toBe(true);
    expect(isPersonalWorkspacePath("/planner")).toBe(true);
    expect(isPersonalWorkspacePath("/grocery-list")).toBe(true);
    expect(isPersonalWorkspacePath("/health")).toBe(true);
    expect(isPersonalWorkspacePath("/profile")).toBe(true);

    expect(isPersonalWorkspacePath("/")).toBe(false);
    expect(isPersonalWorkspacePath("/catalog")).toBe(false);
    expect(isPersonalWorkspacePath("/login")).toBe(false);
    expect(isPersonalWorkspacePath("/signup")).toBe(false);
    expect(isPersonalWorkspacePath("/api/health")).toBe(false);
  });

  it("sanitizes next redirect paths against open redirects and auth loops", () => {
    expect(sanitizeNextPath("/cookbook")).toBe("/cookbook");
    expect(sanitizeNextPath("/planner?date=2026-11-30")).toBe(
      "/planner?date=2026-11-30",
    );

    expect(sanitizeNextPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeNextPath("//evil.example")).toBe("/");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/");
    expect(sanitizeNextPath("/login")).toBe("/");
    expect(sanitizeNextPath("/signup?next=/cookbook")).toBe("/");
    expect(sanitizeNextPath(undefined, "/cookbook")).toBe("/cookbook");
  });

  it("builds login redirect URLs, workspace auth prompts, and maps known error codes only", () => {
    expect(buildLoginRedirectUrl("/cookbook")).toBe("/login?next=%2Fcookbook");
    expect(getAuthPromptForPath("/cookbook")).toMatch(/cookbook/i);
    expect(getAuthPromptForPath("/planner")).toMatch(/meal planner/i);
    expect(getAuthPromptForPath("/profile")).toMatch(/profile/i);
    expect(getAuthPromptForPath("/")).toBeNull();

    expect(getAuthErrorMessage("oauth_cancelled")).toMatch(/cancelled/i);
    expect(getAuthErrorMessage("arbitrary spoofed message")).toBeNull();
  });
});
