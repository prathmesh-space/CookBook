package com.cookbook.app.aichef.domain

import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.NutritionPerServing
import com.cookbook.app.domain.model.RecipeIngredient
import com.cookbook.app.domain.model.RecipeInstruction
import kotlinx.serialization.Serializable

@Serializable
data class AiChefMacroTargets(
    val maxCalories: Double? = null,
    val minProteinG: Double? = null,
    val maxCarbsG: Double? = null,
    val maxFatG: Double? = null,
)

@Serializable
data class AiChefRequest(
    val mealSlot: MealSlot,
    val pantryIngredients: List<String> = emptyList(),
    val dietTags: List<String> = emptyList(),
    val macroTargets: AiChefMacroTargets? = null,
)

@Serializable
data class AiChefRecipeDraft(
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
    val inspirationReasoning: String = "",
    val ingredients: List<RecipeIngredient> = emptyList(),
    val instructions: List<RecipeInstruction> = emptyList(),
    val nutritionPerServing: NutritionPerServing? = null,
)

@Serializable
data class ResolvedNutritionIngredient(
    val index: Int = 0,
    val name: String = "",
    val fdcId: Long = 0L,
    val matchedDescription: String = "",
)

@Serializable
data class AiChefNutritionMeta(
    val resolvedIngredients: List<ResolvedNutritionIngredient> = emptyList(),
    val unresolvedIngredients: List<String> = emptyList(),
)

@Serializable
data class AiChefRecommendResponse(
    val recipe: AiChefRecipeDraft,
    val nutritionMeta: AiChefNutritionMeta = AiChefNutritionMeta(),
)
