package com.cookbook.app.cooking

import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeIngredient
import com.cookbook.app.cookbook.domain.RecipeInstruction
import kotlinx.coroutines.flow.StateFlow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CookingModeViewModelTest {

    private fun sampleRecipe(
        instructions: List<RecipeInstruction> = listOf(
            RecipeInstruction(1, "Saute onions for 5 minutes."),
            RecipeInstruction(2, "Simmer broth 10-12 minutes."),
        ),
    ) = Recipe(
        id = "r-1",
        title = "Onion Soup",
        servings = 4,
        ingredients = listOf(
            RecipeIngredient(name = "Onions", amount = 2.0, unit = "cup"),
            RecipeIngredient(name = "Butter", amount = 1.0, unit = "tbsp"),
        ),
        instructions = instructions,
    )

    @Test
    fun `disables cooking mode entry when instructions are empty`() {
        val gateway = FakeCookingTimerGateway()
        val holder = CookingModeStateHolder(gateway)

        holder.bindRecipe(sampleRecipe(instructions = emptyList()))
        assertFalse(holder.state.value.canStartCooking)
        holder.openCookingMode()
        assertFalse(holder.state.value.isCookingModeOpen)
    }

    @Test
    fun `shares serving scale and checked ingredients between recipe detail and cooking mode`() {
        val gateway = FakeCookingTimerGateway()
        val holder = CookingModeStateHolder(gateway)

        holder.bindRecipe(sampleRecipe())
        assertTrue(holder.state.value.canStartCooking)
        assertEquals(4, holder.state.value.targetServings)

        // Scale to 6 servings and check ingredient 0 in Recipe Detail
        holder.setTargetServings(6)
        holder.toggleIngredient(0)
        assertEquals("3", holder.state.value.scaledIngredients[0].formattedAmount)
        assertEquals("1 1/2", holder.state.value.scaledIngredients[1].formattedAmount)
        assertEquals(setOf(0), holder.state.value.checkedIngredientIndices)

        // Open Cooking Mode: same scale & checked state are visible
        holder.openCookingMode()
        assertTrue(holder.state.value.isCookingModeOpen)
        assertEquals(6, holder.state.value.targetServings)
        assertEquals(setOf(0), holder.state.value.checkedIngredientIndices)

        // Toggle ingredient 1 inside Cooking Mode and close: Recipe Detail retains it
        holder.toggleIngredient(1)
        holder.closeCookingMode()
        assertFalse(holder.state.value.isCookingModeOpen)
        assertEquals(setOf(0, 1), holder.state.value.checkedIngredientIndices)
    }

    @Test
    fun `navigates steps and starts extracted step timers through gateway`() {
        val gateway = FakeCookingTimerGateway()
        val holder = CookingModeStateHolder(gateway)

        holder.bindRecipe(sampleRecipe())
        holder.openCookingMode()

        assertEquals(0, holder.state.value.currentStepIndex)
        assertEquals(listOf(300), holder.state.value.currentStepTimers.map { it.durationSeconds })

        holder.nextStep()
        assertEquals(1, holder.state.value.currentStepIndex)
        assertEquals(listOf(600), holder.state.value.currentStepTimers.map { it.durationSeconds })

        val spec = holder.state.value.currentStepTimers.first()
        holder.startStepTimer(spec)
        assertEquals(1, holder.activeTimers.value.size)
        assertEquals(600, holder.activeTimers.value.first().remainingSeconds)

        holder.previousStep()
        assertEquals(0, holder.state.value.currentStepIndex)
    }
}

private class FakeCookingTimerGateway : CookingTimerGateway {
    private val engine = CookingTimerEngine(clockMs = { 1_000L })
    override val timers: StateFlow<List<ActiveCookingTimer>> = engine.timers

    override fun startTimer(stepNumber: Int, spec: StepTimerSpec) {
        engine.startTimer(stepNumber, spec)
    }

    override fun pauseTimer(instanceId: String) = engine.pauseTimer(instanceId)
    override fun resumeTimer(instanceId: String) = engine.resumeTimer(instanceId)
    override fun addMinute(instanceId: String) = engine.addMinute(instanceId)
    override fun resetTimer(instanceId: String) = engine.resetTimer(instanceId)
    override fun dismissTimer(instanceId: String) = engine.dismissTimer(instanceId)
}
