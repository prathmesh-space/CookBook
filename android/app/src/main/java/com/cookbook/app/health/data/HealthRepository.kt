package com.cookbook.app.health.data

import com.cookbook.app.planner.data.PlannedMeal
import com.cookbook.app.planner.data.PlannerLocalStore
import kotlinx.coroutines.flow.Flow
import java.util.concurrent.CancellationException

class HealthRepository(
    private val localStore: HealthLocalStore,
    private val plannerLocalStore: PlannerLocalStore,
    private val api: HealthApi,
) {
    fun observeGoal(): Flow<NutritionGoal?> = localStore.observeGoal()

    fun observeMealsForDate(date: String): Flow<List<PlannedMeal>> =
        plannerLocalStore.observeMealsInRange(date, date)

    suspend fun refreshGoal(): Result<Unit> {
        return try {
            val goal = api.getGoal()
            localStore.upsertGoal(goal)
            Result.success(Unit)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun saveGoal(
        calories: Double,
        proteinG: Double,
        carbsG: Double,
        fatG: Double,
        sugarG: Double,
    ): Result<NutritionGoal> {
        return try {
            val saved = api.upsertGoal(
                UpsertNutritionGoalRequest(
                    calories = calories,
                    proteinG = proteinG,
                    carbsG = carbsG,
                    fatG = fatG,
                    sugarG = sugarG,
                ),
            )
            localStore.upsertGoal(saved)
            Result.success(saved)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }
}
