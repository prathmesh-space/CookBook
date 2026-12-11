package com.cookbook.app.data.local

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import com.cookbook.app.cookbook.data.local.CookLogEntity
import com.cookbook.app.cookbook.data.local.CookbookDao
import com.cookbook.app.cookbook.data.local.CookbookRecipeEntity
import com.cookbook.app.cookbook.data.local.RecipeNoteEntity
import com.cookbook.app.grocery.data.GroceryCheckoffOutboxEntity
import com.cookbook.app.grocery.data.GroceryDao
import com.cookbook.app.grocery.data.GroceryItemEntity
import com.cookbook.app.health.data.HealthDao
import com.cookbook.app.health.data.NutritionGoalEntity
import com.cookbook.app.planner.data.PlannedMealEntity
import com.cookbook.app.planner.data.PlannerDao

@Entity(tableName = "workspace_sync_state")
data class WorkspaceSyncStateEntity(
    @PrimaryKey val key: String,
    val lastSyncedEpochMs: Long,
)

@Dao
interface WorkspaceSyncStateDao {
    @Query("SELECT * FROM workspace_sync_state WHERE key = :key")
    suspend fun getByKey(key: String): WorkspaceSyncStateEntity?

    @Upsert
    suspend fun upsert(state: WorkspaceSyncStateEntity)
}

@Database(
    entities = [
        WorkspaceSyncStateEntity::class,
        CookbookRecipeEntity::class,
        RecipeNoteEntity::class,
        CookLogEntity::class,
        PlannedMealEntity::class,
        NutritionGoalEntity::class,
        GroceryItemEntity::class,
        GroceryCheckoffOutboxEntity::class,
    ],
    version = 3,
    exportSchema = true,
)
abstract class CookBookDatabase : RoomDatabase() {
    abstract fun workspaceSyncStateDao(): WorkspaceSyncStateDao
    abstract fun cookbookDao(): CookbookDao
    abstract fun plannerDao(): PlannerDao
    abstract fun healthDao(): HealthDao
    abstract fun groceryDao(): GroceryDao

    companion object {
        fun create(context: Context): CookBookDatabase =
            Room.databaseBuilder(
                context.applicationContext,
                CookBookDatabase::class.java,
                "cookbook.db",
            ).fallbackToDestructiveMigration().build()
    }
}
