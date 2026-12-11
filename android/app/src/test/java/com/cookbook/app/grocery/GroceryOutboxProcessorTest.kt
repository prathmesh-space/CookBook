package com.cookbook.app.grocery

import com.cookbook.app.grocery.data.GroceryApi
import com.cookbook.app.grocery.data.GroceryCheckoffOutboxEntry
import com.cookbook.app.grocery.data.GroceryItem
import com.cookbook.app.grocery.data.GroceryLocalStore
import com.cookbook.app.grocery.data.GroceryOutboxProcessor
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GroceryOutboxProcessorTest {

    @Test
    fun `replays queued checkoff and removes outbox entry on 200`() = runTest {
        val localStore = InMemoryGroceryLocalStore(
            initialItems = listOf(sampleItem(id = "item-1", checked = true)),
        )
        localStore.upsertOutboxEntry(
            GroceryCheckoffOutboxEntry(
                itemId = "item-1",
                checked = true,
                updatedAtEpochMs = 1000L,
            ),
        )

        var patchCount = 0
        var lastBody = ""
        val engine = MockEngine { request ->
            if (request.method == HttpMethod.Patch && request.url.encodedPath == "/api/grocery-list/item-1") {
                patchCount++
                lastBody = (request.body as TextContent).text
                respond(
                    content = ByteReadChannel(
                        """{"item":{"id":"item-1","userId":"u1","name":"Flour","amount":2.0,"unit":"cup","checked":true,"sourceRecipeId":null,"sourceDateRange":null,"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:01:00Z"}}""",
                    ),
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                )
            } else {
                error("Unexpected request: ${request.method} ${request.url}")
            }
        }

        val processor = GroceryOutboxProcessor(
            localStore = localStore,
            api = GroceryApi(testClient(engine)),
        )

        val result = processor.processPendingCheckoffs()

        assertEquals(1, result.syncedCount)
        assertEquals(0, result.dropped404Count)
        assertEquals(0, result.retryCount)
        assertEquals(1, patchCount)
        assertTrue(lastBody.contains("\"checked\":true"))
        assertTrue(localStore.getPendingOutbox().isEmpty())
    }

    @Test
    fun `coalesces repeated toggles for same item idempotently`() = runTest {
        val localStore = InMemoryGroceryLocalStore(
            initialItems = listOf(sampleItem(id = "item-1", checked = false)),
        )
        localStore.upsertOutboxEntry(GroceryCheckoffOutboxEntry("item-1", checked = true, updatedAtEpochMs = 100L))
        localStore.upsertOutboxEntry(GroceryCheckoffOutboxEntry("item-1", checked = false, updatedAtEpochMs = 200L))
        localStore.upsertOutboxEntry(GroceryCheckoffOutboxEntry("item-1", checked = true, updatedAtEpochMs = 300L))

        val pending = localStore.getPendingOutbox()
        assertEquals(1, pending.size)
        assertEquals(true, pending.first().checked)
    }

    @Test
    fun `silently drops queued checkoff and removes local item when server returns 404`() = runTest {
        val localStore = InMemoryGroceryLocalStore(
            initialItems = listOf(sampleItem(id = "missing-item", checked = true)),
        )
        localStore.upsertOutboxEntry(
            GroceryCheckoffOutboxEntry(
                itemId = "missing-item",
                checked = true,
                updatedAtEpochMs = 1000L,
            ),
        )

        val engine = MockEngine { request ->
            if (request.method == HttpMethod.Patch && request.url.encodedPath == "/api/grocery-list/missing-item") {
                respond(
                    content = ByteReadChannel("""{"error":{"code":"not_found","message":"Grocery item not found"}}"""),
                    status = HttpStatusCode.NotFound,
                    headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                )
            } else {
                error("Unexpected request: ${request.method} ${request.url}")
            }
        }

        val processor = GroceryOutboxProcessor(
            localStore = localStore,
            api = GroceryApi(testClient(engine)),
        )

        val result = processor.processPendingCheckoffs()

        assertEquals(0, result.syncedCount)
        assertEquals(1, result.dropped404Count)
        assertEquals(0, result.retryCount)
        assertTrue(localStore.getPendingOutbox().isEmpty())
        assertTrue(localStore.observeItems().first().isEmpty())
    }

    @Test
    fun `keeps outbox entry and signals retry on 500 server error`() = runTest {
        val localStore = InMemoryGroceryLocalStore(
            initialItems = listOf(sampleItem(id = "item-2", checked = true)),
        )
        localStore.upsertOutboxEntry(
            GroceryCheckoffOutboxEntry(
                itemId = "item-2",
                checked = true,
                updatedAtEpochMs = 1000L,
            ),
        )

        val engine = MockEngine {
            respond(
                content = ByteReadChannel("""{"error":{"code":"internal_error","message":"boom"}}"""),
                status = HttpStatusCode.InternalServerError,
                headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
            )
        }

        val processor = GroceryOutboxProcessor(
            localStore = localStore,
            api = GroceryApi(testClient(engine)),
        )

        val result = processor.processPendingCheckoffs()

        assertEquals(0, result.syncedCount)
        assertEquals(0, result.dropped404Count)
        assertEquals(1, result.retryCount)
        assertEquals(1, localStore.getPendingOutbox().size)
    }

    private fun testClient(engine: MockEngine) = CookBookHttpClientFactory.create(
        engine = engine,
        baseUrl = "https://cookbook.test",
        tokenProvider = object : TokenProvider {
            override suspend fun currentAccessToken(): String = "token-123"
            override suspend fun refreshAccessToken(): String? = null
        },
        onSessionExpired = {},
    )

    private fun sampleItem(id: String, checked: Boolean) = GroceryItem(
        id = id,
        userId = "u1",
        name = "Flour",
        amount = 2.0,
        unit = "cup",
        checked = checked,
        sourceRecipeId = null,
        sourceDateRange = null,
        createdAt = "2026-01-01T00:00:00Z",
        updatedAt = "2026-01-01T00:00:00Z",
    )
}

class InMemoryGroceryLocalStore(
    initialItems: List<GroceryItem> = emptyList(),
) : GroceryLocalStore {
    private val items = MutableStateFlow(initialItems)
    private val outbox = LinkedHashMap<String, GroceryCheckoffOutboxEntry>()

    override fun observeItems(): Flow<List<GroceryItem>> = items

    override suspend fun replaceAllItems(newItems: List<GroceryItem>) {
        items.value = newItems
    }

    override suspend fun upsertItems(newItems: List<GroceryItem>) {
        val byId = items.value.associateBy { it.id }.toMutableMap()
        newItems.forEach { byId[it.id] = it }
        items.value = byId.values.toList()
    }

    override suspend fun updateItemChecked(itemId: String, checked: Boolean) {
        items.value = items.value.map {
            if (it.id == itemId) it.copy(checked = checked) else it
        }
    }

    override suspend fun deleteItemById(itemId: String) {
        items.value = items.value.filterNot { it.id == itemId }
    }

    override suspend fun deleteCheckedItems() {
        items.value = items.value.filterNot { it.checked }
    }

    override suspend fun upsertOutboxEntry(entry: GroceryCheckoffOutboxEntry) {
        outbox[entry.itemId] = entry
    }

    override suspend fun getPendingOutbox(): List<GroceryCheckoffOutboxEntry> =
        outbox.values.sortedBy { it.updatedAtEpochMs }

    override suspend fun removeOutboxEntry(itemId: String) {
        outbox.remove(itemId)
    }
}
