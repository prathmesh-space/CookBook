package com.cookbook.app.grocery.data

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

@Entity(tableName = "grocery_items")
data class GroceryItemEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val name: String,
    val amount: Double?,
    val unit: String,
    val checked: Boolean,
    val sourceRecipeId: String?,
    val sourceDateRange: String?,
    val createdAt: String,
    val updatedAt: String,
) {
    fun toDomain(): GroceryItem = GroceryItem(
        id = id,
        userId = userId,
        name = name,
        amount = amount,
        unit = unit,
        checked = checked,
        sourceRecipeId = sourceRecipeId,
        sourceDateRange = sourceDateRange,
        createdAt = createdAt,
        updatedAt = updatedAt,
    )

    companion object {
        fun fromDomain(item: GroceryItem): GroceryItemEntity = GroceryItemEntity(
            id = item.id,
            userId = item.userId,
            name = item.name,
            amount = item.amount,
            unit = item.unit,
            checked = item.checked,
            sourceRecipeId = item.sourceRecipeId,
            sourceDateRange = item.sourceDateRange,
            createdAt = item.createdAt,
            updatedAt = item.updatedAt,
        )
    }
}

@Entity(tableName = "grocery_checkoff_outbox")
data class GroceryCheckoffOutboxEntity(
    @PrimaryKey val itemId: String,
    val checked: Boolean,
    val updatedAtEpochMs: Long,
) {
    fun toDomain(): GroceryCheckoffOutboxEntry = GroceryCheckoffOutboxEntry(
        itemId = itemId,
        checked = checked,
        updatedAtEpochMs = updatedAtEpochMs,
    )

    companion object {
        fun fromDomain(entry: GroceryCheckoffOutboxEntry): GroceryCheckoffOutboxEntity =
            GroceryCheckoffOutboxEntity(
                itemId = entry.itemId,
                checked = entry.checked,
                updatedAtEpochMs = entry.updatedAtEpochMs,
            )
    }
}

@Dao
interface GroceryDao {
    @Query("SELECT * FROM grocery_items ORDER BY checked ASC, createdAt ASC, name ASC")
    fun observeAll(): Flow<List<GroceryItemEntity>>

    @Upsert
    suspend fun upsertAll(items: List<GroceryItemEntity>)

    @Query("DELETE FROM grocery_items")
    suspend fun clearAll()

    @Transaction
    suspend fun replaceAll(items: List<GroceryItemEntity>) {
        clearAll()
        upsertAll(items)
    }

    @Query("UPDATE grocery_items SET checked = :checked WHERE id = :itemId")
    suspend fun updateChecked(itemId: String, checked: Boolean)

    @Query("DELETE FROM grocery_items WHERE id = :itemId")
    suspend fun deleteById(itemId: String)

    @Query("DELETE FROM grocery_items WHERE checked = 1")
    suspend fun deleteChecked()

    @Upsert
    suspend fun upsertOutbox(entry: GroceryCheckoffOutboxEntity)

    @Query("SELECT * FROM grocery_checkoff_outbox ORDER BY updatedAtEpochMs ASC")
    suspend fun getPendingOutbox(): List<GroceryCheckoffOutboxEntity>

    @Query("DELETE FROM grocery_checkoff_outbox WHERE itemId = :itemId")
    suspend fun deleteOutboxEntry(itemId: String)
}

interface GroceryLocalStore {
    fun observeItems(): Flow<List<GroceryItem>>
    suspend fun replaceAllItems(newItems: List<GroceryItem>)
    suspend fun upsertItems(newItems: List<GroceryItem>)
    suspend fun updateItemChecked(itemId: String, checked: Boolean)
    suspend fun deleteItemById(itemId: String)
    suspend fun deleteCheckedItems()
    suspend fun upsertOutboxEntry(entry: GroceryCheckoffOutboxEntry)
    suspend fun getPendingOutbox(): List<GroceryCheckoffOutboxEntry>
    suspend fun removeOutboxEntry(itemId: String)
}

class RoomGroceryLocalStore(
    private val dao: GroceryDao,
) : GroceryLocalStore {
    override fun observeItems(): Flow<List<GroceryItem>> =
        dao.observeAll().map { rows -> rows.map { it.toDomain() } }

    override suspend fun replaceAllItems(newItems: List<GroceryItem>) {
        dao.replaceAll(newItems.map(GroceryItemEntity::fromDomain))
    }

    override suspend fun upsertItems(newItems: List<GroceryItem>) {
        dao.upsertAll(newItems.map(GroceryItemEntity::fromDomain))
    }

    override suspend fun updateItemChecked(itemId: String, checked: Boolean) {
        dao.updateChecked(itemId, checked)
    }

    override suspend fun deleteItemById(itemId: String) {
        dao.deleteById(itemId)
    }

    override suspend fun deleteCheckedItems() {
        dao.deleteChecked()
    }

    override suspend fun upsertOutboxEntry(entry: GroceryCheckoffOutboxEntry) {
        dao.upsertOutbox(GroceryCheckoffOutboxEntity.fromDomain(entry))
    }

    override suspend fun getPendingOutbox(): List<GroceryCheckoffOutboxEntry> =
        dao.getPendingOutbox().map { it.toDomain() }

    override suspend fun removeOutboxEntry(itemId: String) {
        dao.deleteOutboxEntry(itemId)
    }
}
