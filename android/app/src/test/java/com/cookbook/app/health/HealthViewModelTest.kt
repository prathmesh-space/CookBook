package com.cookbook.app.health

import com.cookbook.app.health.data.HealthApi
import com.cookbook.app.health.data.HealthLocalStore
import com.cookbook.app.health.data.HealthRepository
import com.cookbook.app.health.data.NutritionGoal
import com.cookbook.app.health.ui.HealthViewModel
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import com.cookbook.app.planner.InMemoryPlannerLocalStore
import com.cookbook.app.planner.data.NutritionMacros
import com.cookbook.app.planner.data.PlannedMeal
import com.cookbook.app.planner.data.PlannedRecipeSummary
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
import io.ktor.http.headersOf
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import java.io.IOException
import java.time.LocalDate

@OptIn(ExperimentalCoroutinesApi::class)
class HealthViewModelTest {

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
    fun `computes daily macro comparison from cached goal and planned meals when offline`() = runTest(testDispatcher) {
        val healthStore = InMemoryHealthLocalStore(
            initialGoal = NutritionGoal(
                userId = "u1",
                calories = 2000.0,
                proteinG = 120.0,
                carbsG = 220.0,
                fatG = 70.0,
                sugarG = 40.0,
                updatedAt = "2026-12-11T00:00:00Z",
            ),
        )
        val plannerStore = InMemoryPlannerLocalStore(
            initialMeals = listOf(
                PlannedMeal(
                    id = "m-1",
                    userId = "u1",
                    planDate = "2026-12-11",
                    mealSlot = "lunch",
                    recipeId = "r-1",
                    servingsMultiplier = 1.5,
                    recipe = PlannedRecipeSummary(
                        id = "r-1",
                        title = "Chicken Bowl",
                        nutritionPerServing = NutritionMacros(
                            calories = 400.0,
                            proteinG = 30.0,
                            carbsG = 40.0,
                            fatG = 10.0,
                            sugarG = 4.0,
                        ),
                    ),
                ),
                PlannedMeal(
                    id = "m-2",
                    userId = "u1",
                    planDate = "2026-12-12",
                    mealSlot = "dinner",
                    recipeId = "r-2",
                    servingsMultiplier = 1.0,
                    recipe = PlannedRecipeSummary(
                        id = "r-2",
                        title = "Other Day Soup",
                        nutritionPerServing = NutritionMacros(calories = 999.0),
                    ),
                ),
            ),
        )
        val engine = mockEngine { throw IOException("Offline") }
        val repo = HealthRepository(healthStore, plannerStore, HealthApi(testClient(engine)))
        val viewModel = HealthViewModel(repo, initialDate = LocalDate.of(2026, 12, 11))
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertNotNull(state.goal)
        assertEquals(600.0, state.dailyTotals.calories, 0.01)
        assertEquals(45.0, state.dailyTotals.proteinG, 0.01)
        assertEquals(60.0, state.dailyTotals.carbsG, 0.01)
        assertEquals(15.0, state.dailyTotals.fatG, 0.01)
        assertEquals(6.0, state.dailyTotals.sugarG, 0.01)
        assertNotNull(state.offlineNotice)
    }

    @Test
    fun `rejects negative nutrition goal values and saves valid goal online`() = runTest(testDispatcher) {
        val healthStore = InMemoryHealthLocalStore()
        val plannerStore = InMemoryPlannerLocalStore()
        var putCount = 0
        val engine = mockEngine { request ->
            when {
                request.method == HttpMethod.Get && request.url.encodedPath == "/api/nutrition-goals" -> {
                    respond(
                        content = ByteReadChannel("""{"goal":null}"""),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                request.method == HttpMethod.Put && request.url.encodedPath == "/api/nutrition-goals" -> {
                    putCount++
                    respond(
                        content = ByteReadChannel(
                            """{"goal":{"userId":"u1","calories":2100,"proteinG":140,"carbsG":210,"fatG":65,"sugarG":35,"updatedAt":"2026-12-11T01:00:00Z"}}""",
                        ),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                else -> error("Unexpected ${request.method} ${request.url}")
            }
        }
        val repo = HealthRepository(healthStore, plannerStore, HealthApi(testClient(engine)))
        val viewModel = HealthViewModel(repo, initialDate = LocalDate.of(2026, 12, 11))
        advanceUntilIdle()

        viewModel.saveGoal(
            caloriesText = "-100",
            proteinText = "140",
            carbsText = "210",
            fatText = "65",
            sugarText = "35",
        )
        advanceUntilIdle()
        assertNotNull(viewModel.uiState.value.errorMessage)
        assertEquals(0, putCount)

        viewModel.saveGoal(
            caloriesText = "2100",
            proteinText = "140",
            carbsText = "210",
            fatText = "65",
            sugarText = "35",
        )
        advanceUntilIdle()
        assertNull(viewModel.uiState.value.errorMessage)
        assertEquals(1, putCount)
        assertEquals(2100.0, viewModel.uiState.value.goal!!.calories, 0.01)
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

class InMemoryHealthLocalStore(
    initialGoal: NutritionGoal? = null,
) : HealthLocalStore {
    private val goal = MutableStateFlow(initialGoal)

    override fun observeGoal(): Flow<NutritionGoal?> = goal

    override suspend fun upsertGoal(newGoal: NutritionGoal?) {
        goal.value = newGoal
    }
}
