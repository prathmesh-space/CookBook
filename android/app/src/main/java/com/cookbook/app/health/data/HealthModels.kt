package com.cookbook.app.health.data

import com.cookbook.app.planner.data.PlannedMeal
import kotlinx.serialization.Serializable

@Serializable
data class NutritionGoal(
    val userId: String = "",
    val calories: Double = 0.0,
    val proteinG: Double = 0.0,
    val carbsG: Double = 0.0,
    val fatG: Double = 0.0,
    val sugarG: Double = 0.0,
    val updatedAt: String = "",
)

@Serializable
data class NutritionGoalResponse(
    val goal: NutritionGoal? = null,
)

@Serializable
data class UpsertNutritionGoalRequest(
    val calories: Double,
    val proteinG: Double,
    val carbsG: Double,
    val fatG: Double,
    val sugarG: Double,
)

data class DailyMacroTotals(
    val calories: Double = 0.0,
    val proteinG: Double = 0.0,
    val carbsG: Double = 0.0,
    val fatG: Double = 0.0,
    val sugarG: Double = 0.0,
    val mealCount: Int = 0,
    val trackedMealCount: Int = 0,
) {
    companion object {
        fun fromMeals(meals: List<PlannedMeal>): DailyMacroTotals {
            var calories = 0.0
            var protein = 0.0
            var carbs = 0.0
            var fat = 0.0
            var sugar = 0.0
            var tracked = 0
            for (meal in meals) {
                val nutrition = meal.recipe.nutritionPerServing ?: continue
                val mult = meal.servingsMultiplier
                calories += nutrition.calories * mult
                protein += nutrition.proteinG * mult
                carbs += nutrition.carbsG * mult
                fat += nutrition.fatG * mult
                sugar += nutrition.sugarG * mult
                tracked++
            }
            return DailyMacroTotals(
                calories = calories,
                proteinG = protein,
                carbsG = carbs,
                fatG = fat,
                sugarG = sugar,
                mealCount = meals.size,
                trackedMealCount = tracked,
            )
        }
    }
}
