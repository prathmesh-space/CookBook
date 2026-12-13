package com.cookbook.app.grocery.data

import kotlinx.coroutines.flow.Flow
import java.util.concurrent.CancellationException

fun interface GroceryOutboxScheduler {
    fun scheduleCheckoffSync()
}

class GroceryRepository(
    private val localStore: GroceryLocalStore,
    private val api: GroceryApi,
    private val outboxScheduler: GroceryOutboxScheduler,
    private val clockMs: () -> Long = { System.currentTimeMillis() },
) {
    fun observeItems(): Flow<List<GroceryItem>> = localStore.observeItems()

    suspend fun refreshFromServer(): Result<Unit> {
        return try {
            // Replay any queued checkoffs first so server state doesn't clobber offline toggles.
            GroceryOutboxProcessor(localStore, api).processPendingCheckoffs()
            val remote = api.listItems()
            val pendingById = localStore.getPendingOutbox().associateBy { it.itemId }
            val merged = remote.map { item ->
                val pending = pendingById[item.id]
                if (pending != null) item.copy(checked = pending.checked) else item
            }
            localStore.replaceAllItems(merged)
            Result.success(Unit)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun toggleItemChecked(itemId: String, checked: Boolean) {
        localStore.updateItemChecked(itemId, checked)
        localStore.upsertOutboxEntry(
            GroceryCheckoffOutboxEntry(
                itemId = itemId,
                checked = checked,
                updatedAtEpochMs = clockMs(),
            ),
        )
        outboxScheduler.scheduleCheckoffSync()
    }

    suspend fun addManualItem(name: String, amount: Double?, unit: String): Result<GroceryListBatchResult> {
        return try {
            val result = api.addManualItem(name.trim(), amount, unit.trim())
            if (result.items.isNotEmpty()) {
                localStore.upsertItems(result.items)
            }
            Result.success(result)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun importFromMealPlan(startDate: String, endDate: String): Result<GroceryListBatchResult> {
        return try {
            val result = api.importFromMealPlan(startDate, endDate)
            if (result.items.isNotEmpty()) {
                localStore.upsertItems(result.items)
            }
            Result.success(result)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun deleteItem(itemId: String): Result<Unit> {
        return try {
            api.deleteItem(itemId)
            localStore.deleteItemById(itemId)
            localStore.removeOutboxEntry(itemId)
            Result.success(Unit)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }

    suspend fun clearChecked(): Result<Int> {
        return try {
            val count = api.clearChecked()
            localStore.deleteCheckedItems()
            Result.success(count)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Throwable) {
            Result.failure(error)
        }
    }
}
