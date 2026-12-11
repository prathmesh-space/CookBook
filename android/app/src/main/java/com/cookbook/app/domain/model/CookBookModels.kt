package com.cookbook.app.domain.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class MealSlot {
    @SerialName("breakfast")
    Breakfast,
    @SerialName("lunch")
    Lunch,
    @SerialName("dinner")
    Dinner,
    @SerialName("snack")
    Snack;

    val apiValue: String
        get() = when (this) {
            Breakfast -> "breakfast"
            Lunch -> "lunch"
            Dinner -> "dinner"
            Snack -> "snack"
        }

    val label: String
        get() = when (this) {
            Breakfast -> "Breakfast"
            Lunch -> "Lunch"
            Dinner -> "Dinner"
            Snack -> "Snack"
        }
}

@Serializable
data class RecipeIngredient(
    val name: String,
    val amount: Double,
    val unit: String = "",
    val usdaFdcId: Long? = null,
)

@Serializable
data class RecipeInstruction(
    val stepNumber: Int,
    val text: String,
)

@Serializable
data class NutritionPerServing(
    val calories: Double = 0.0,
    val proteinG: Double = 0.0,
    val carbsG: Double = 0.0,
    val fatG: Double = 0.0,
    val sugarG: Double = 0.0,
    val source: String = "estimated",
)

@Serializable
data class AdaptedFromRef(
    val id: String,
    val title: String,
)

@Serializable
data class Recipe(
    val id: String,
    val ownerId: String? = null,
    val source: String = "curated",
    val isPublic: Boolean = true,
    val sourceRecipeId: String? = null,
    val adaptedFrom: AdaptedFromRef? = null,
    val authorName: String? = null,
    val authorUsername: String? = null,
    val authorAvatarUrl: String? = null,
    val title: String,
    val summary: String = "",
    val cuisines: List<String> = emptyList(),
    val mealSlots: List<MealSlot> = emptyList(),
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
    val isFavorite: Boolean? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Serializable
data class CatalogFacets(
    val diets: List<String> = emptyList(),
    val intolerances: List<String> = emptyList(),
    val cuisines: List<String> = emptyList(),
    val mealSlots: List<MealSlot> = emptyList(),
)

data class CatalogQuery(
    val query: String = "",
    val diets: List<String> = emptyList(),
    val intolerances: List<String> = emptyList(),
    val cuisines: List<String> = emptyList(),
    val mealSlots: List<MealSlot> = emptyList(),
    val page: Int = 1,
    val pageSize: Int = 6,
    val mode: String? = null,
)

@Serializable
data class CatalogPageResult(
    val mode: String = "search",
    val items: List<Recipe> = emptyList(),
    val totalCount: Int = 0,
    val page: Int = 1,
    val pageSize: Int = 6,
    val totalPages: Int = 0,
    val facets: CatalogFacets = CatalogFacets(),
)

@Serializable
data class CatalogRecipeResponse(
    val recipe: Recipe,
)

@Serializable
data class PlannedMeal(
    val id: String,
    val userId: String = "",
    val planDate: String,
    val mealSlot: MealSlot,
    val recipeId: String,
    val servingsMultiplier: Double = 1.0,
    val recipe: Recipe,
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Serializable
data class PlannerMealsResponse(
    val meals: List<PlannedMeal> = emptyList(),
)

@Serializable
data class SaveToCookbookRequest(
    val sourceRecipeId: String,
)

@Serializable
data class SaveToCookbookResponse(
    val recipe: Recipe,
)
