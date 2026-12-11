package com.cookbook.app.planner.data

import kotlinx.serialization.Serializable
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.TemporalAdjusters

@Serializable
data class NutritionMacros(
    val calories: Double = 0.0,
    val proteinG: Double = 0.0,
    val carbsG: Double = 0.0,
    val fatG: Double = 0.0,
    val sugarG: Double = 0.0,
    val source: String = "manual",
)

@Serializable
data class PlannedRecipeSummary(
    val id: String,
    val title: String,
    val servings: Int = 1,
    val prepMinutes: Int? = null,
    val cookMinutes: Int? = null,
    val imageUrl: String? = null,
    val nutritionPerServing: NutritionMacros? = null,
)

@Serializable
data class PlannedMeal(
    val id: String,
    val userId: String,
    val planDate: String,
    val mealSlot: String,
    val recipeId: String,
    val servingsMultiplier: Double = 1.0,
    val recipe: PlannedRecipeSummary,
    val createdAt: String = "",
    val updatedAt: String = "",
)

@Serializable
data class PlannerListResponse(
    val meals: List<PlannedMeal> = emptyList(),
)

@Serializable
data class PlannerItemResponse(
    val meal: PlannedMeal,
)

@Serializable
data class CookbookRecipesListResponse(
    val recipes: List<PlannedRecipeSummary> = emptyList(),
)

@Serializable
data class ScheduleMealRequest(
    val planDates: List<String>,
    val mealSlot: String,
    val recipeId: String,
    val servingsMultiplier: Double,
)

@Serializable
data class UpdatePlannedMealRequest(
    val planDate: String? = null,
    val mealSlot: String? = null,
    val servingsMultiplier: Double? = null,
)

data class CalendarDayCell(
    val date: LocalDate,
    val inCurrentMonth: Boolean,
)

object PlannerCalendar {
    val mealSlots: List<String> = listOf("breakfast", "lunch", "dinner", "snack")

    fun weekDaysFor(anchorDate: LocalDate): List<LocalDate> {
        val sunday = anchorDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY))
        return (0..6).map { sunday.plusDays(it.toLong()) }
    }

    fun monthGridFor(yearMonth: YearMonth): List<List<CalendarDayCell>> {
        val firstOfMonth = yearMonth.atDay(1)
        val gridStart = firstOfMonth.with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY))
        val lastOfMonth = yearMonth.atEndOfMonth()
        val gridEnd = lastOfMonth.with(TemporalAdjusters.nextOrSame(DayOfWeek.SATURDAY))

        val weeks = mutableListOf<List<CalendarDayCell>>()
        var cursor = gridStart
        while (!cursor.isAfter(gridEnd)) {
            val week = (0..6).map { offset ->
                val day = cursor.plusDays(offset.toLong())
                CalendarDayCell(
                    date = day,
                    inCurrentMonth = day.year == yearMonth.year && day.month == yearMonth.month,
                )
            }
            weeks.add(week)
            cursor = cursor.plusWeeks(1)
        }
        return weeks
    }
}
