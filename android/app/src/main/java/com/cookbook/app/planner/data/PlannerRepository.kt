package com.cookbook.app.planner.data

import kotlinx.coroutines.flow.Flow
import java.util.concurrent.CancellationException

class PlannerRepository(
    private val localStore: PlannerLocalStore,
    private val api: PlannerApi,
) {
    fun observeMealsInRange(startDate: String, endDate: String): Flow<List<PlannedMeal>> =
        localStore.observeMealsInRange(startDate, endDate)

    suspend fun refreshRange(startDate: String, endDate: String): Result<Unit> {
        return try {
            val remote = api.listMeals(startDate, endDate)
            localStore.replaceMealsInRange(startDate, endDate, remote)
            Result.success(Unit)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun scheduleMeal(
        planDates: List<String>,
        mealSlot: String,
        recipeId: String,
        servingsMultiplier: Double,
    ): Result<List<PlannedMeal>> {
        return try {
            val created = api.scheduleMeal(planDates, mealSlot, recipeId, servingsMultiplier)
            localStore.upsertMeals(created)
            Result.success(created)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun updateMeal(
        mealId: String,
        planDate: String? = null,
        mealSlot: String? = null,
        servingsMultiplier: Double? = null,
    ): Result<PlannedMeal> {
        return try {
            val updated = api.updateMeal(mealId, planDate, mealSlot, servingsMultiplier)
            localStore.upsertMeals(listOf(updated))
            Result.success(updated)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun removeMeal(mealId: String): Result<Unit> {
        return try {
            api.removeMeal(mealId)
            localStore.deleteMeal(mealId)
            Result.success(Unit)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun listCookbookRecipes(): Result<List<PlannedRecipeSummary>> {
        return try {
            Result.success(api.listCookbookRecipes())
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }
}
