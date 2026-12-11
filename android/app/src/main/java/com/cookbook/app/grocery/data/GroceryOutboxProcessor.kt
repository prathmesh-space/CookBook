package com.cookbook.app.grocery.data

import java.util.concurrent.CancellationException

class GroceryOutboxProcessor(
    private val localStore: GroceryLocalStore,
    private val api: GroceryApi,
) {
    suspend fun processPendingCheckoffs(): OutboxSyncResult {
        val pending = localStore.getPendingOutbox()
        var synced = 0
        var dropped404 = 0
        var retries = 0

        for (entry in pending) {
            try {
                when (val result = api.setItemChecked(entry.itemId, entry.checked)) {
                    is PatchGroceryResult.Success -> {
                        localStore.upsertItems(listOf(result.item))
                        localStore.removeOutboxEntry(entry.itemId)
                        synced++
                    }
                    PatchGroceryResult.NotFound -> {
                        // Silently drop queued checkoffs whose server item was deleted.
                        localStore.removeOutboxEntry(entry.itemId)
                        localStore.deleteItemById(entry.itemId)
                        dropped404++
                    }
                    is PatchGroceryResult.Failure -> {
                        retries++
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Throwable) {
                retries++
            }
        }

        return OutboxSyncResult(
            syncedCount = synced,
            dropped404Count = dropped404,
            retryCount = retries,
        )
    }
}
