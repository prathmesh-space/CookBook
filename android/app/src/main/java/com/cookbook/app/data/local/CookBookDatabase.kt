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
    entities = [WorkspaceSyncStateEntity::class],
    version = 1,
    exportSchema = true,
)
abstract class CookBookDatabase : RoomDatabase() {
    abstract fun workspaceSyncStateDao(): WorkspaceSyncStateDao

    companion object {
        fun create(context: Context): CookBookDatabase =
            Room.databaseBuilder(
                context.applicationContext,
                CookBookDatabase::class.java,
                "cookbook.db",
            ).build()
    }
}
