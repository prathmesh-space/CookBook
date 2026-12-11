package com.cookbook.app.cookbook.domain

import kotlinx.serialization.Serializable

@Serializable
data class RecipeIngredient(
    val name: String,
    val amount: Double,
    val unit: String = "",
    val usdaFdcId: Int? = null,
)

@Serializable
data class RecipeInstruction(
    val stepNumber: Int,
    val text: String,
)

@Serializable
data class NutritionPerServing(
    val calories: Double,
    val proteinG: Double,
    val carbsG: Double,
    val fatG: Double,
    val sugarG: Double,
    val source: String = "estimated",
)

@Serializable
data class AdaptedFrom(
    val id: String,
    val title: String,
)

@Serializable
data class Recipe(
    val id: String,
    val ownerId: String? = null,
    val source: String = "custom",
    val isPublic: Boolean = false,
    val sourceRecipeId: String? = null,
    val adaptedFrom: AdaptedFrom? = null,
    val authorName: String? = null,
    val authorUsername: String? = null,
    val authorAvatarUrl: String? = null,
    val title: String,
    val summary: String = "",
    val cuisines: List<String> = emptyList(),
    val mealSlots: List<String> = emptyList(),
    val dietTags: List<String> = emptyList(),
    val intolerances: List<String> = emptyList(),
    val servings: Int = 1,
    val prepMinutes: Int? = null,
    val cookMinutes: Int? = null,
    val imageUrl: String? = null,
    val sourceUrl: String? = null,
    val ingredients: List<RecipeIngredient> = emptyList(),
    val instructions: List<RecipeInstruction> = emptyList(),
    val nutritionPerServing: NutritionPerServing? = null,
    val isFavorite: Boolean = false,
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Serializable
data class CookbookCounts(
    val all: Int = 0,
    val savedCopy: Int = 0,
    val custom: Int = 0,
    val ai: Int = 0,
    val imported: Int = 0,
    val favorites: Int = 0,
)

@Serializable
data class CookbookResult(
    val items: List<Recipe> = emptyList(),
    val counts: CookbookCounts = CookbookCounts(),
)

@Serializable
data class RecipeNote(
    val userId: String,
    val recipeId: String,
    val note: String,
    val createdAt: String,
    val updatedAt: String,
)

@Serializable
data class CookLog(
    val id: String,
    val userId: String,
    val recipeId: String,
    val cookedAt: String,
    val note: String = "",
    val createdAt: String,
    val updatedAt: String,
)

enum class CookbookSourceFilter(val apiValue: String, val label: String) {
    All("all", "All Recipes"),
    SavedCopy("saved_copy", "Saved"),
    Custom("custom", "Custom"),
    Ai("ai", "AI Chef"),
    Imported("imported", "Imported"),
}

@Serializable
data class RecipeInstructionInput(
    val text: String,
)

@Serializable
data class RecipeAuthorRequest(
    val title: String,
    val summary: String = "",
    val cuisines: List<String> = emptyList(),
    val mealSlots: List<String> = emptyList(),
    val dietTags: List<String> = emptyList(),
    val intolerances: List<String> = emptyList(),
    val servings: Int = 1,
    val prepMinutes: Int? = null,
    val cookMinutes: Int? = null,
    val imageUrl: String? = null,
    val source: String? = null,
    val sourceRecipeId: String? = null,
    val sourceUrl: String? = null,
    val ingredients: List<RecipeIngredient> = emptyList(),
    val instructions: List<RecipeInstructionInput> = emptyList(),
    val nutritionPerServing: NutritionPerServing? = null,
)

@Serializable
data class RecipeAuthorDraft(
    val title: String = "",
    val summary: String = "",
    val cuisines: List<String> = emptyList(),
    val mealSlots: List<String> = emptyList(),
    val dietTags: List<String> = emptyList(),
    val intolerances: List<String> = emptyList(),
    val servings: Int = 1,
    val prepMinutes: Int? = null,
    val cookMinutes: Int? = null,
    val imageUrl: String? = null,
    val sourceRecipeId: String? = null,
    val sourceUrl: String? = null,
    val ingredients: List<RecipeIngredient> = emptyList(),
    val instructions: List<RecipeInstruction> = emptyList(),
    val nutritionPerServing: NutritionPerServing? = null,
)

@Serializable
data class ImportRecipeResponse(
    val draft: RecipeAuthorDraft,
    val extractionMethod: String = "llm",
)

@Serializable
data class UploadCoverImageResponse(
    val imageUrl: String,
)

fun Recipe.canPublishToCatalog(): Boolean = source == "custom" || source == "ai"

fun Recipe.toVariationDraft(): RecipeAuthorDraft {
    val suffix = " (Variation)"
    val maxBase = 120 - suffix.length
    val trimmedTitle = title.trim()
    val base = if (trimmedTitle.length > maxBase) {
        trimmedTitle.take(maxBase).trimEnd()
    } else {
        trimmedTitle
    }
    return RecipeAuthorDraft(
        title = "$base$suffix",
        summary = summary,
        cuisines = cuisines,
        mealSlots = mealSlots,
        dietTags = dietTags,
        intolerances = intolerances,
        servings = servings.coerceAtLeast(1),
        prepMinutes = prepMinutes,
        cookMinutes = cookMinutes,
        imageUrl = imageUrl,
        sourceRecipeId = id,
        sourceUrl = null,
        ingredients = ingredients,
        instructions = instructions,
        nutritionPerServing = nutritionPerServing,
    )
}

fun Recipe.toEditDraft(): RecipeAuthorDraft = RecipeAuthorDraft(
    title = title,
    summary = summary,
    cuisines = cuisines,
    mealSlots = mealSlots,
    dietTags = dietTags,
    intolerances = intolerances,
    servings = servings.coerceAtLeast(1),
    prepMinutes = prepMinutes,
    cookMinutes = cookMinutes,
    imageUrl = imageUrl,
    sourceRecipeId = sourceRecipeId,
    sourceUrl = sourceUrl,
    ingredients = ingredients,
    instructions = instructions,
    nutritionPerServing = nutritionPerServing,
)
