package com.cookbook.app.health.data

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

@Entity(tableName = "nutrition_goals")
data class NutritionGoalEntity(
    @PrimaryKey val id: String = SINGLETON_ID,
    val userId: String,
    val calories: Double,
    val proteinG: Double,
    val carbsG: Double,
    val fatG: Double,
    val sugarG: Double,
    val updatedAt: String,
) {
    fun toDomain(): NutritionGoal = NutritionGoal(
        userId = userId,
        calories = calories,
        proteinG = proteinG,
        carbsG = carbsG,
        fatG = fatG,
        sugarG = sugarG,
        updatedAt = updatedAt,
    )

    companion object {
        const val SINGLETON_ID = "current_user_goal"

        fun fromDomain(goal: NutritionGoal): NutritionGoalEntity = NutritionGoalEntity(
            id = SINGLETON_ID,
            userId = goal.userId,
            calories = goal.calories,
            proteinG = goal.proteinG,
            carbsG = goal.carbsG,
            fatG = goal.fatG,
            sugarG = goal.sugarG,
            updatedAt = goal.updatedAt,
        )
    }
}

@Dao
interface HealthDao {
    @Query("SELECT * FROM nutrition_goals WHERE id = 'current_user_goal' LIMIT 1")
    fun observeGoal(): Flow<NutritionGoalEntity?>

    @Upsert
    suspend fun upsertGoal(goal: NutritionGoalEntity)

    @Query("DELETE FROM nutrition_goals")
    suspend fun clearGoal()
}

interface HealthLocalStore {
    fun observeGoal(): Flow<NutritionGoal?>
    suspend fun upsertGoal(newGoal: NutritionGoal?)
}

class RoomHealthLocalStore(
    private val dao: HealthDao,
) : HealthLocalStore {
    override fun observeGoal(): Flow<NutritionGoal?> =
        dao.observeGoal().map { it?.toDomain() }

    override suspend fun upsertGoal(newGoal: NutritionGoal?) {
        if (newGoal == null) {
            dao.clearGoal()
        } else {
            dao.upsertGoal(NutritionGoalEntity.fromDomain(newGoal))
        }
    }
}
