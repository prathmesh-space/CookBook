package com.cookbook.app.cooking

import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeInstruction
import com.cookbook.app.domain.scaling.CulinaryScaling
import com.cookbook.app.domain.scaling.ScaledIngredient
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class CookingModeUiState(
    val recipe: Recipe? = null,
    val targetServings: Int = 1,
    val checkedIngredientIndices: Set<Int> = emptySet(),
    val currentStepIndex: Int = 0,
    val isCookingModeOpen: Boolean = false,
) {
    val instructions: List<RecipeInstruction>
        get() = recipe?.instructions.orEmpty().sortedBy { it.stepNumber }

    val canStartCooking: Boolean
        get() = instructions.isNotEmpty()

    val currentStep: RecipeInstruction?
        get() = instructions.getOrNull(currentStepIndex)

    val currentStepTimers: List<StepTimerSpec>
        get() = currentStep?.let { extractStepTimers(it.text) }.orEmpty()

    val scaledIngredients: List<ScaledIngredient>
        get() {
            val r = recipe ?: return emptyList()
            return CulinaryScaling.scaleIngredients(r.ingredients, r.servings, targetServings)
        }
}

class CookingModeStateHolder(
    private val timerGateway: CookingTimerGateway,
) {
    private val _state = MutableStateFlow(CookingModeUiState())
    val state: StateFlow<CookingModeUiState> = _state.asStateFlow()

    val activeTimers: StateFlow<List<ActiveCookingTimer>> = timerGateway.timers

    fun bindRecipe(recipe: Recipe) {
        val current = _state.value
        val isNewRecipe = current.recipe?.id != recipe.id
        _state.value = if (isNewRecipe) {
            CookingModeUiState(
                recipe = recipe,
                targetServings = CulinaryScaling.clampServings(recipe.servings),
                checkedIngredientIndices = emptySet(),
                currentStepIndex = 0,
                isCookingModeOpen = false,
            )
        } else {
            current.copy(recipe = recipe)
        }
    }

    fun setTargetServings(servings: Int) {
        _state.value = _state.value.copy(targetServings = CulinaryScaling.clampServings(servings))
    }

    fun toggleIngredient(index: Int) {
        val current = _state.value.checkedIngredientIndices
        val next = if (index in current) current - index else current + index
        _state.value = _state.value.copy(checkedIngredientIndices = next)
    }

    fun clearCheckedIngredients() {
        _state.value = _state.value.copy(checkedIngredientIndices = emptySet())
    }

    fun openCookingMode() {
        if (!_state.value.canStartCooking) return
        _state.value = _state.value.copy(
            isCookingModeOpen = true,
            currentStepIndex = _state.value.currentStepIndex.coerceIn(
                0,
                (_state.value.instructions.size - 1).coerceAtLeast(0),
            ),
        )
    }

    fun closeCookingMode() {
        _state.value = _state.value.copy(isCookingModeOpen = false)
    }

    fun nextStep() {
        val maxIndex = (_state.value.instructions.size - 1).coerceAtLeast(0)
        _state.value = _state.value.copy(
            currentStepIndex = (_state.value.currentStepIndex + 1).coerceAtMost(maxIndex),
        )
    }

    fun previousStep() {
        _state.value = _state.value.copy(
            currentStepIndex = (_state.value.currentStepIndex - 1).coerceAtLeast(0),
        )
    }

    fun startStepTimer(spec: StepTimerSpec) {
        val stepNum = _state.value.currentStep?.stepNumber ?: 1
        timerGateway.startTimer(stepNum, spec)
    }

    fun pauseTimer(instanceId: String) = timerGateway.pauseTimer(instanceId)
    fun resumeTimer(instanceId: String) = timerGateway.resumeTimer(instanceId)
    fun addMinute(instanceId: String) = timerGateway.addMinute(instanceId)
    fun resetTimer(instanceId: String) = timerGateway.resetTimer(instanceId)
    fun dismissTimer(instanceId: String) = timerGateway.dismissTimer(instanceId)
}
