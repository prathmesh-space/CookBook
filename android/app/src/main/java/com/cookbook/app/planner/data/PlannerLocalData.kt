package com.cookbook.app.planner.data

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import com.cookbook.app.network.CookBookHttpClientFactory
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString

@Entity(tableName = "planned_meals")
data class PlannedMealEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planDate: String,
    val mealSlot: String,
    val recipeId: String,
    val servingsMultiplier: Double,
    val recipeJson: String,
    val createdAt: String,
    val updatedAt: String,
) {
    fun toDomain(): PlannedMeal = PlannedMeal(
        id = id,
        userId = userId,
        planDate = planDate,
        mealSlot = mealSlot,
        recipeId = recipeId,
        servingsMultiplier = servingsMultiplier,
        recipe = CookBookHttpClientFactory.defaultJson.decodeFromString(recipeJson),
        createdAt = createdAt,
        updatedAt = updatedAt,
    )

    companion object {
        fun fromDomain(meal: PlannedMeal): PlannedMealEntity = PlannedMealEntity(
            id = meal.id,
            userId = meal.userId,
            planDate = meal.planDate,
            mealSlot = meal.mealSlot,
            recipeId = meal.recipeId,
            servingsMultiplier = meal.servingsMultiplier,
            recipeJson = CookBookHttpClientFactory.defaultJson.encodeToString(meal.recipe),
            createdAt = meal.createdAt,
            updatedAt = meal.updatedAt,
        )
    }
}

@Dao
interface PlannerDao {
    @Query(
        "SELECT * FROM planned_meals WHERE planDate >= :startDate AND planDate <= :endDate ORDER BY planDate ASC, mealSlot ASC",
    )
    fun observeInRange(startDate: String, endDate: String): Flow<List<PlannedMealEntity>>

    @Upsert
    suspend fun upsertAll(meals: List<PlannedMealEntity>)

    @Query("DELETE FROM planned_meals WHERE planDate >= :startDate AND planDate <= :endDate")
    suspend fun deleteInRange(startDate: String, endDate: String)

    @Transaction
    suspend fun replaceInRange(startDate: String, endDate: String, meals: List<PlannedMealEntity>) {
        deleteInRange(startDate, endDate)
        upsertAll(meals)
    }

    @Query("DELETE FROM planned_meals WHERE id = :mealId")
    suspend fun deleteById(mealId: String)
}

interface PlannerLocalStore {
    fun observeMealsInRange(startDate: String, endDate: String): Flow<List<PlannedMeal>>
    suspend fun replaceMealsInRange(startDate: String, endDate: String, newMeals: List<PlannedMeal>)
    suspend fun upsertMeals(newMeals: List<PlannedMeal>)
    suspend fun deleteMeal(mealId: String)
}

class RoomPlannerLocalStore(
    private val dao: PlannerDao,
) : PlannerLocalStore {
    override fun observeMealsInRange(startDate: String, endDate: String): Flow<List<PlannedMeal>> =
        dao.observeInRange(startDate, endDate).map { rows -> rows.map { it.toDomain() } }

    override suspend fun replaceMealsInRange(
        startDate: String,
        endDate: String,
        newMeals: List<PlannedMeal>,
    ) {
        dao.replaceInRange(startDate, endDate, newMeals.map(PlannedMealEntity::fromDomain))
    }

    override suspend fun upsertMeals(newMeals: List<PlannedMeal>) {
        dao.upsertAll(newMeals.map(PlannedMealEntity::fromDomain))
    }

    override suspend fun deleteMeal(mealId: String) {
        dao.deleteById(mealId)
    }
}
