package com.cookbook.app.planner

import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import com.cookbook.app.planner.data.NutritionMacros
import com.cookbook.app.planner.data.PlannedMeal
import com.cookbook.app.planner.data.PlannedRecipeSummary
import com.cookbook.app.planner.data.PlannerApi
import com.cookbook.app.planner.data.PlannerLocalStore
import com.cookbook.app.planner.data.PlannerRepository
import com.cookbook.app.planner.ui.PlannerViewModel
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
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException
import java.time.LocalDate

@OptIn(ExperimentalCoroutinesApi::class)
class PlannerViewModelTest {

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
    fun `displays cached meals immediately when offline`() = runTest(testDispatcher) {
        val localStore = InMemoryPlannerLocalStore(
            initialMeals = listOf(
                sampleMeal(id = "m-1", date = "2026-12-11", slot = "dinner", title = "Herb Pasta"),
            ),
        )
        val engine = mockEngine { throw IOException("Offline") }
        val repo = PlannerRepository(localStore, PlannerApi(testClient(engine)))
        val viewModel = PlannerViewModel(
            repository = repo,
            initialDate = LocalDate.of(2026, 12, 11),
        )
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals("2026-12-11", state.selectedDate.toString())
        assertEquals(1, state.mealsForSelectedDate.size)
        assertEquals("Herb Pasta", state.mealsForSelectedDate.first().recipe.title)
        assertNotNull(state.offlineNotice)
    }

    @Test
    fun `online schedule, edit, and remove update cached meals and week-month views`() = runTest(testDispatcher) {
        val localStore = InMemoryPlannerLocalStore()
        val engine = mockEngine { request ->
            when {
                request.method == HttpMethod.Get && request.url.encodedPath == "/api/planner" -> {
                    respond(
                        content = ByteReadChannel("""{"meals":[]}"""),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                request.method == HttpMethod.Get && request.url.encodedPath == "/api/cookbook" -> {
                    respond(
                        content = ByteReadChannel(
                            """{"recipes":[{"id":"r-1","title":"Shakshuka","servings":2,"prepMinutes":10,"cookMinutes":20,"imageUrl":null,"nutritionPerServing":{"calories":320,"proteinG":18,"carbsG":22,"fatG":16,"sugarG":6,"source":"manual"}}]}""",
                        ),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                request.method == HttpMethod.Post && request.url.encodedPath == "/api/planner" -> {
                    respond(
                        content = ByteReadChannel(
                            """{"meals":[{"id":"m-10","userId":"u1","planDate":"2026-12-11","mealSlot":"breakfast","recipeId":"r-1","servingsMultiplier":1.5,"recipe":{"id":"r-1","title":"Shakshuka","servings":2,"prepMinutes":10,"cookMinutes":20,"imageUrl":null,"nutritionPerServing":{"calories":320,"proteinG":18,"carbsG":22,"fatG":16,"sugarG":6,"source":"manual"}},"createdAt":"2026-12-11T00:00:00Z","updatedAt":"2026-12-11T00:00:00Z"}]}""",
                        ),
                        status = HttpStatusCode.Created,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                request.method == HttpMethod.Patch && request.url.encodedPath == "/api/planner/m-10" -> {
                    respond(
                        content = ByteReadChannel(
                            """{"meal":{"id":"m-10","userId":"u1","planDate":"2026-12-11","mealSlot":"lunch","recipeId":"r-1","servingsMultiplier":2.0,"recipe":{"id":"r-1","title":"Shakshuka","servings":2,"prepMinutes":10,"cookMinutes":20,"imageUrl":null,"nutritionPerServing":{"calories":320,"proteinG":18,"carbsG":22,"fatG":16,"sugarG":6,"source":"manual"}},"createdAt":"2026-12-11T00:00:00Z","updatedAt":"2026-12-11T01:00:00Z"}}""",
                        ),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                request.method == HttpMethod.Delete && request.url.encodedPath == "/api/planner/m-10" -> {
                    respond(
                        content = ByteReadChannel("""{"ok":true}"""),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                    )
                }
                else -> error("Unexpected ${request.method} ${request.url}")
            }
        }
        val repo = PlannerRepository(localStore, PlannerApi(testClient(engine)))
        val viewModel = PlannerViewModel(
            repository = repo,
            initialDate = LocalDate.of(2026, 12, 11),
        )
        advanceUntilIdle()

        assertFalse(viewModel.uiState.value.monthExpanded)
        viewModel.toggleMonthExpanded()
        assertTrue(viewModel.uiState.value.monthExpanded)
        assertTrue(viewModel.uiState.value.monthWeeks.size >= 4)

        viewModel.scheduleMeal(
            planDates = listOf("2026-12-11"),
            mealSlot = "breakfast",
            recipeId = "r-1",
            servingsMultiplier = 1.5,
        )
        advanceUntilIdle()
        assertEquals(1, viewModel.uiState.value.mealsForSelectedDate.size)
        assertEquals("breakfast", viewModel.uiState.value.mealsForSelectedDate.first().mealSlot)

        viewModel.updateMeal(
            mealId = "m-10",
            planDate = "2026-12-11",
            mealSlot = "lunch",
            servingsMultiplier = 2.0,
        )
        advanceUntilIdle()
        assertEquals("lunch", viewModel.uiState.value.mealsForSelectedDate.first().mealSlot)
        assertEquals(2.0, viewModel.uiState.value.mealsForSelectedDate.first().servingsMultiplier, 0.01)

        viewModel.removeMeal("m-10")
        advanceUntilIdle()
        assertTrue(viewModel.uiState.value.mealsForSelectedDate.isEmpty())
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

    private fun sampleMeal(id: String, date: String, slot: String, title: String) = PlannedMeal(
        id = id,
        userId = "u1",
        planDate = date,
        mealSlot = slot,
        recipeId = "r-$id",
        servingsMultiplier = 1.0,
        recipe = PlannedRecipeSummary(
            id = "r-$id",
            title = title,
            servings = 2,
            prepMinutes = 15,
            cookMinutes = 25,
            imageUrl = null,
            nutritionPerServing = NutritionMacros(
                calories = 450.0,
                proteinG = 20.0,
                carbsG = 55.0,
                fatG = 15.0,
                sugarG = 5.0,
            ),
        ),
    )
}

class InMemoryPlannerLocalStore(
    initialMeals: List<PlannedMeal> = emptyList(),
) : PlannerLocalStore {
    private val meals = MutableStateFlow(initialMeals)

    override fun observeMealsInRange(startDate: String, endDate: String): Flow<List<PlannedMeal>> =
        meals.map { list ->
            list.filter { it.planDate in startDate..endDate }
                .sortedWith(compareBy({ it.planDate }, { it.mealSlot }))
        }

    override suspend fun replaceMealsInRange(
        startDate: String,
        endDate: String,
        newMeals: List<PlannedMeal>,
    ) {
        val outside = meals.value.filterNot { it.planDate in startDate..endDate }
        meals.value = outside + newMeals
    }

    override suspend fun upsertMeals(newMeals: List<PlannedMeal>) {
        val byId = meals.value.associateBy { it.id }.toMutableMap()
        newMeals.forEach { byId[it.id] = it }
        meals.value = byId.values.toList()
    }

    override suspend fun deleteMeal(mealId: String) {
        meals.value = meals.value.filterNot { it.id == mealId }
    }
}
