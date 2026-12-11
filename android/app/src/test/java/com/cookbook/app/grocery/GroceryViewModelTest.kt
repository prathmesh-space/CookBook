package com.cookbook.app.grocery

import com.cookbook.app.grocery.data.GroceryApi
import com.cookbook.app.grocery.data.GroceryItem
import com.cookbook.app.grocery.data.GroceryOutboxScheduler
import com.cookbook.app.grocery.data.GroceryRepository
import com.cookbook.app.grocery.ui.GroceryViewModel
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockEngineConfig
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException

@OptIn(ExperimentalCoroutinesApi::class)
class GroceryViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `offline toggle updates local item immediately and enqueues outbox sync`() = runTest(testDispatcher) {
        val localStore = InMemoryGroceryLocalStore(
            initialItems = listOf(
                GroceryItem(
                    id = "g-1",
                    userId = "u1",
                    name = "Olive Oil",
                    amount = 2.0,
                    unit = "tbsp",
                    checked = false,
                ),
            ),
        )
        var scheduledCount = 0
        val scheduler = GroceryOutboxScheduler { scheduledCount++ }
        val engine = mockEngine {
            throw IOException("Offline")
        }
        val repo = GroceryRepository(
            localStore = localStore,
            api = GroceryApi(testClient(engine)),
            outboxScheduler = scheduler,
            clockMs = { 42_000L },
        )
        val viewModel = GroceryViewModel(repo)
        advanceUntilIdle()

        viewModel.toggleItem("g-1", checked = true)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals(1, state.items.size)
        assertTrue(state.items.first().checked)
        assertEquals(1, scheduledCount)
        val pending = localStore.getPendingOutbox()
        assertEquals(1, pending.size)
        assertEquals("g-1", pending.first().itemId)
        assertTrue(pending.first().checked)
        assertEquals(42_000L, pending.first().updatedAtEpochMs)
    }

    @Test
    fun `online manual add and meal plan import update items`() = runTest(testDispatcher) {
        val localStore = InMemoryGroceryLocalStore()
        val scheduler = GroceryOutboxScheduler {}
        val engine = mockEngine { request ->
            when {
                request.method == HttpMethod.Get && request.url.encodedPath == "/api/grocery-list" -> {
                    respond(
                        content = ByteReadChannel("""{"items":[]}"""),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                request.method == HttpMethod.Post && request.url.encodedPath == "/api/grocery-list" -> {
                    val body = (request.body as TextContent).text
                    if (body.contains("\"mode\":\"manual\"")) {
                        respond(
                            content = ByteReadChannel(
                                """{"items":[{"id":"g-2","userId":"u1","name":"Garlic","amount":3.0,"unit":"clove","checked":false}],"addedCount":1,"updatedCount":0}""",
                            ),
                            status = HttpStatusCode.Created,
                            headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                        )
                    } else {
                        respond(
                            content = ByteReadChannel(
                                """{"items":[{"id":"g-3","userId":"u1","name":"Tomato","amount":4.0,"unit":"whole","checked":false}],"addedCount":1,"updatedCount":0,"mealCount":2}""",
                            ),
                            status = HttpStatusCode.Created,
                            headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                        )
                    }
                }
                else -> error("Unexpected ${request.method} ${request.url}")
            }
        }
        val repo = GroceryRepository(localStore, GroceryApi(testClient(engine)), scheduler)
        val viewModel = GroceryViewModel(repo)
        advanceUntilIdle()

        viewModel.addManualItem(name = "Garlic", amountText = "3", unit = "clove")
        advanceUntilIdle()

        assertEquals(1, viewModel.uiState.value.items.size)
        assertEquals("Garlic", viewModel.uiState.value.items.first().name)

        viewModel.importFromMealPlan(startDate = "2026-12-07", endDate = "2026-12-13")
        advanceUntilIdle()

        val names = localStore.observeItems().first().map { it.name }.toSet()
        assertTrue(names.contains("Garlic"))
        assertTrue(names.contains("Tomato"))
        assertFalse(viewModel.uiState.value.isMutating)
    }

    private fun mockEngine(
        handler: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData,
    ) = MockEngine(
        MockEngineConfig().apply {
            dispatcher = testDispatcher
            addHandler(handler)
        },
    )

    private fun testClient(engine: MockEngine) = CookBookHttpClientFactory.create(
        engine = engine,
        baseUrl = "https://cookbook.test",
        tokenProvider = object : TokenProvider {
            override suspend fun currentAccessToken(): String = "token-123"
            override suspend fun refreshAccessToken(): String? = null
        },
        onSessionExpired = {},
    )
}
