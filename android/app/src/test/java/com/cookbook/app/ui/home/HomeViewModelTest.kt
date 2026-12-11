package com.cookbook.app.ui.home

import com.cookbook.app.data.remote.HomeRepository
import com.cookbook.app.data.remote.HomeSnapshot
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.PlannedMeal
import com.cookbook.app.domain.model.Recipe
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.LocalDate

@OptIn(ExperimentalCoroutinesApi::class)
class HomeViewModelTest {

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
    fun `load populates todayMeals and catalogPicks on success`() = runTest {
        val sampleRecipe = Recipe(id = "r1", title = "Harvest Soup", servings = 4)
        val sampleMeal = PlannedMeal(
            id = "m1",
            planDate = "2026-12-11",
            mealSlot = MealSlot.Dinner,
            recipeId = "r1",
            servingsMultiplier = 1.5,
            recipe = sampleRecipe,
        )
        val fakeRepo = object : HomeRepository {
            override suspend fun loadHomeSnapshot(
                localDate: String,
                isSignedIn: Boolean,
            ): Result<HomeSnapshot> {
                assertEquals("2026-12-11", localDate)
                assertTrue(isSignedIn)
                return Result.success(
                    HomeSnapshot(
                        todayMeals = listOf(sampleMeal),
                        catalogPicks = listOf(sampleRecipe),
                    ),
                )
            }
        }

        val viewModel = HomeViewModel(
            homeRepository = fakeRepo,
            dateProvider = { LocalDate.of(2026, 12, 11) },
        )

        viewModel.load(isSignedIn = true)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertFalse(state.isLoading)
        assertNull(state.errorMessage)
        assertTrue(state.isSignedIn)
        assertEquals(1, state.todayMeals.size)
        assertEquals("Harvest Soup", state.todayMeals.single().recipe.title)
        assertEquals(1, state.catalogPicks.size)
    }

    @Test
    fun `load sets errorMessage when repository fails`() = runTest {
        val fakeRepo = object : HomeRepository {
            override suspend fun loadHomeSnapshot(
                localDate: String,
                isSignedIn: Boolean,
            ): Result<HomeSnapshot> = Result.failure(IllegalStateException("Network offline"))
        }

        val viewModel = HomeViewModel(
            homeRepository = fakeRepo,
            dateProvider = { LocalDate.of(2026, 12, 11) },
        )

        viewModel.load(isSignedIn = false)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertFalse(state.isLoading)
        assertEquals("Network offline", state.errorMessage)
        assertTrue(state.todayMeals.isEmpty())
        assertTrue(state.catalogPicks.isEmpty())
    }
}
