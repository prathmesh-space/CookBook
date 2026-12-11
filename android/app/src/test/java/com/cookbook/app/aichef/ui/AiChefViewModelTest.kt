package com.cookbook.app.aichef.ui

import com.cookbook.app.aichef.data.AiChefRepository
import com.cookbook.app.aichef.domain.AiChefRecipeDraft
import com.cookbook.app.aichef.domain.AiChefRecommendResponse
import com.cookbook.app.aichef.domain.AiChefRequest
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.NutritionPerServing
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.domain.model.RecipeIngredient
import com.cookbook.app.domain.model.RecipeInstruction
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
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
class AiChefViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private class FakeAiChefRepository : AiChefRepository {
        val requests = mutableListOf<AiChefRequest>()
        var pendingGate: CompletableDeferred<Result<AiChefRecommendResponse>>? = null
        var nextGenerateResult: Result<AiChefRecommendResponse> = Result.success(
            AiChefRecommendResponse(
                recipe = AiChefRecipeDraft(
                    title = "Herb Chickpea Skillet",
                    summary = "Quick high-protein vegetarian dinner.",
                    cuisines = listOf("Mediterranean"),
                    mealSlots = listOf(MealSlot.Dinner),
                    dietTags = listOf("vegetarian"),
                    servings = 2,
                    prepMinutes = 10,
                    cookMinutes = 15,
                    inspirationReasoning = "Matches your vegetarian & Mediterranean preferences.",
                    ingredients = listOf(RecipeIngredient("chickpeas", 400.0, "g")),
                    instructions = listOf(RecipeInstruction(1, "Simmer chickpeas with herbs.")),
                    nutritionPerServing = NutritionPerServing(
                        calories = 410.0,
                        proteinG = 19.0,
                        carbsG = 52.0,
                        fatG = 12.0,
                        sugarG = 5.0,
                        source = "usda",
                    ),
                ),
            ),
        )
        var saveResult: Result<Recipe> = Result.success(
            Recipe(
                id = "saved-ai-1",
                source = "ai",
                isPublic = false,
                title = "Herb Chickpea Skillet",
                servings = 2,
            ),
        )

        override suspend fun generateRecipe(request: AiChefRequest): Result<AiChefRecommendResponse> {
            requests.add(request)
            val gate = pendingGate
            return gate?.await() ?: nextGenerateResult
        }

        override suspend fun saveToCookbook(draft: AiChefRecipeDraft): Result<Recipe> = saveResult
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
    fun `generate submits dietary cuisine and meal slot filters and renders recipe with nutrition`() = runTest {
        val repo = FakeAiChefRepository()
        val vm = AiChefViewModel(repo)

        vm.selectMealSlot(MealSlot.Lunch)
        vm.toggleDiet("vegetarian")
        vm.toggleCuisine("Mediterranean")
        vm.updatePantryInput("chickpeas, lemon")
        vm.generate()
        advanceUntilIdle()

        assertEquals(1, repo.requests.size)
        val req = repo.requests.single()
        assertEquals(MealSlot.Lunch, req.mealSlot)
        assertEquals(listOf("chickpeas", "lemon"), req.pantryIngredients)
        assertTrue(req.dietTags.contains("vegetarian"))
        assertTrue(req.dietTags.contains("mediterranean"))

        val state = vm.uiState.value
        assertFalse(state.isGenerating)
        assertNull(state.errorMessage)
        assertEquals("Herb Chickpea Skillet", state.generated?.recipe?.title)
        assertEquals(410.0, state.generated?.recipe?.nutritionPerServing?.calories ?: 0.0, 0.01)
    }

    @Test
    fun `cancelGeneration aborts in-flight loading state without error`() = runTest {
        val repo = FakeAiChefRepository().apply {
            pendingGate = CompletableDeferred()
        }
        val vm = AiChefViewModel(repo)

        vm.generate()
        runCurrent()
        assertTrue(vm.uiState.value.isGenerating)

        vm.cancelGeneration()
        advanceUntilIdle()

        assertFalse(vm.uiState.value.isGenerating)
        assertNull(vm.uiState.value.errorMessage)
        assertNull(vm.uiState.value.generated)
    }

    @Test
    fun `saveToCookbook saves generated recipe and exposes savedRecipe`() = runTest {
        val repo = FakeAiChefRepository()
        val vm = AiChefViewModel(repo)

        vm.generate()
        advanceUntilIdle()
        assertNotNull(vm.uiState.value.generated)

        vm.saveToCookbook()
        advanceUntilIdle()

        assertFalse(vm.uiState.value.isSaving)
        assertEquals("saved-ai-1", vm.uiState.value.savedRecipe?.id)
    }
}
