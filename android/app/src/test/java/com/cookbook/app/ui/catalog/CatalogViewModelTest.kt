package com.cookbook.app.ui.catalog

import com.cookbook.app.data.remote.CatalogRepository
import com.cookbook.app.domain.model.AdaptedFromRef
import com.cookbook.app.domain.model.CatalogFacets
import com.cookbook.app.domain.model.CatalogPageResult
import com.cookbook.app.domain.model.CatalogQuery
import com.cookbook.app.domain.model.MealSlot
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
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CatalogViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private class FakeCatalogRepository : CatalogRepository {
        val queries = mutableListOf<CatalogQuery>()
        var page1Result = Result.success(
            CatalogPageResult(
                items = listOf(
                    Recipe(id = "r1", title = "Lemon Pasta", servings = 2),
                ),
                totalCount = 2,
                page = 1,
                pageSize = 12,
                totalPages = 2,
                facets = CatalogFacets(
                    diets = listOf("vegetarian", "vegan"),
                    cuisines = listOf("Italian"),
                    mealSlots = listOf(MealSlot.Dinner),
                ),
            ),
        )
        var page2Result = Result.success(
            CatalogPageResult(
                items = listOf(
                    Recipe(id = "r2", title = "Herb Focaccia", servings = 6),
                ),
                totalCount = 2,
                page = 2,
                pageSize = 12,
                totalPages = 2,
            ),
        )
        var detailResult = Result.success(
            Recipe(
                id = "r-deep",
                title = "Deep Linked Tart",
                servings = 4,
                adaptedFrom = AdaptedFromRef(id = "orig-1", title = "Classic Tart"),
            ),
        )
        var saveResult = Result.success(
            Recipe(
                id = "copy-1",
                source = "saved_copy",
                sourceRecipeId = "r-deep",
                title = "Deep Linked Tart",
                servings = 4,
            ),
        )

        override suspend fun queryCatalog(query: CatalogQuery): Result<CatalogPageResult> {
            queries.add(query)
            return if (query.page == 2) page2Result else page1Result
        }

        override suspend fun getCatalogRecipe(recipeId: String): Result<Recipe> = detailResult

        override suspend fun saveToCookbook(sourceRecipeId: String): Result<Recipe> = saveResult
    }

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `refresh and loadNextPage append paginated items without duplicates`() = runTest {
        val repo = FakeCatalogRepository()
        val viewModel = CatalogViewModel(repo)

        viewModel.refresh()
        advanceUntilIdle()

        assertEquals(1, viewModel.uiState.value.items.size)
        assertTrue(viewModel.uiState.value.canLoadMore)

        viewModel.loadNextPage()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertEquals(2, state.items.size)
        assertEquals(listOf("r1", "r2"), state.items.map { it.id })
        assertEquals(2, state.page)
        assertFalse(state.canLoadMore)
    }

    @Test
    fun `search and filter toggles reset to page 1 with active params`() = runTest {
        val repo = FakeCatalogRepository()
        val viewModel = CatalogViewModel(repo)

        viewModel.onQueryChange("focaccia")
        viewModel.toggleDiet("vegan")
        viewModel.toggleCuisine("Italian")
        viewModel.toggleMealSlot(MealSlot.Dinner)
        advanceUntilIdle()

        val lastQuery = repo.queries.last()
        assertEquals("focaccia", lastQuery.query)
        assertEquals(listOf("vegan"), lastQuery.diets)
        assertEquals(listOf("Italian"), lastQuery.cuisines)
        assertEquals(listOf(MealSlot.Dinner), lastQuery.mealSlots)
        assertEquals(1, lastQuery.page)

        viewModel.clearFilters()
        advanceUntilIdle()
        assertFalse(viewModel.uiState.value.hasActiveFilters)
    }

    @Test
    fun `openRecipeById loads detail, clamps servings, and saves snapshot to Cookbook`() = runTest {
        val repo = FakeCatalogRepository()
        val viewModel = CatalogViewModel(repo)

        viewModel.openRecipeById("r-deep")
        advanceUntilIdle()

        val detailState = viewModel.uiState.value
        assertNotNull(detailState.selectedRecipe)
        assertEquals("Deep Linked Tart", detailState.selectedRecipe?.title)
        assertEquals(4, detailState.targetServings)
        assertNull(detailState.detailError)

        viewModel.setTargetServings(40)
        assertEquals(24, viewModel.uiState.value.targetServings)

        viewModel.setTargetServings(0)
        assertEquals(1, viewModel.uiState.value.targetServings)

        viewModel.saveSelectedToCookbook()
        advanceUntilIdle()

        val savedState = viewModel.uiState.value
        assertFalse(savedState.isSavingToCookbook)
        assertEquals("copy-1", savedState.savedCopyId)
        assertTrue(savedState.saveSuccessMessage?.contains("Deep Linked Tart") == true)
    }
}
