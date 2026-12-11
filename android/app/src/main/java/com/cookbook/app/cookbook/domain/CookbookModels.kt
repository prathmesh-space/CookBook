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
