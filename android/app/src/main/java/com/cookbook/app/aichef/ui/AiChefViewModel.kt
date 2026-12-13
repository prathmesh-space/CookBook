package com.cookbook.app.aichef.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.aichef.data.AiChefRepository
import com.cookbook.app.aichef.domain.AiChefMacroTargets
import com.cookbook.app.aichef.domain.AiChefRecommendResponse
import com.cookbook.app.aichef.domain.AiChefRequest
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.Recipe
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AiChefUiState(
    val selectedMealSlot: MealSlot = MealSlot.Dinner,
    val selectedDiets: Set<String> = emptySet(),
    val selectedCuisines: Set<String> = emptySet(),
    val pantryInput: String = "",
    val maxCaloriesInput: String = "",
    val minProteinInput: String = "",
    val isGenerating: Boolean = false,
    val isSaving: Boolean = false,
    val generated: AiChefRecommendResponse? = null,
    val savedRecipe: Recipe? = null,
    val errorMessage: String? = null,
)

class AiChefViewModel(
    private val repository: AiChefRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(AiChefUiState())
    val uiState: StateFlow<AiChefUiState> = _uiState.asStateFlow()

    private var generationJob: Job? = null

    fun selectMealSlot(slot: MealSlot) {
        _uiState.update { it.copy(selectedMealSlot = slot) }
    }

    fun toggleDiet(diet: String) {
        val normalized = diet.trim().lowercase()
        if (normalized.isEmpty()) return
        _uiState.update { state ->
            val updated = if (normalized in state.selectedDiets) {
                state.selectedDiets - normalized
            } else {
                state.selectedDiets + normalized
            }
            state.copy(selectedDiets = updated)
        }
    }

    fun toggleCuisine(cuisine: String) {
        val normalized = cuisine.trim()
        if (normalized.isEmpty()) return
        _uiState.update { state ->
            val updated = if (normalized in state.selectedCuisines) {
                state.selectedCuisines - normalized
            } else {
                state.selectedCuisines + normalized
            }
            state.copy(selectedCuisines = updated)
        }
    }

    fun updatePantryInput(value: String) {
        _uiState.update { it.copy(pantryInput = value) }
    }

    fun updateMaxCaloriesInput(value: String) {
        _uiState.update { it.copy(maxCaloriesInput = value) }
    }

    fun updateMinProteinInput(value: String) {
        _uiState.update { it.copy(minProteinInput = value) }
    }

    fun generate() {
        generationJob?.cancel()
        val snapshot = _uiState.value
        val pantry = snapshot.pantryInput
            .split(',', '\n')
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .take(20)
        val combinedTags = (
            snapshot.selectedDiets +
                snapshot.selectedCuisines.map { it.lowercase() }
            ).distinct().take(15)
        val maxCalories = snapshot.maxCaloriesInput.trim().toDoubleOrNull()?.takeIf { it >= 0.0 }
        val minProtein = snapshot.minProteinInput.trim().toDoubleOrNull()?.takeIf { it >= 0.0 }
        val macroTargets = if (maxCalories != null || minProtein != null) {
            AiChefMacroTargets(maxCalories = maxCalories, minProteinG = minProtein)
        } else {
            null
        }

        _uiState.update {
            it.copy(
                isGenerating = true,
                errorMessage = null,
                savedRecipe = null,
            )
        }

        generationJob = viewModelScope.launch {
            try {
                val result = repository.generateRecipe(
                    AiChefRequest(
                        mealSlot = snapshot.selectedMealSlot,
                        pantryIngredients = pantry,
                        dietTags = combinedTags,
                        macroTargets = macroTargets,
                    ),
                )
                result.fold(
                    onSuccess = { response ->
                        _uiState.update {
                            it.copy(
                                isGenerating = false,
                                generated = response,
                                errorMessage = null,
                            )
                        }
                    },
                    onFailure = { error ->
                        _uiState.update {
                            it.copy(
                                isGenerating = false,
                                errorMessage = error.message ?: "Unable to generate recipe.",
                            )
                        }
                    },
                )
            } catch (cancelled: CancellationException) {
                _uiState.update { it.copy(isGenerating = false) }
                throw cancelled
            }
        }
    }

    fun cancelGeneration() {
        generationJob?.cancel()
        generationJob = null
        _uiState.update { it.copy(isGenerating = false, errorMessage = null) }
    }

    fun saveToCookbook() {
        val draft = _uiState.value.generated?.recipe ?: return
        if (_uiState.value.isSaving) return
        _uiState.update { it.copy(isSaving = true, errorMessage = null) }
        viewModelScope.launch {
            repository.saveToCookbook(draft).fold(
                onSuccess = { saved ->
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            savedRecipe = saved,
                            errorMessage = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            errorMessage = error.message ?: "Could not save recipe to Cookbook.",
                        )
                    }
                },
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    companion object {
        val DIET_OPTIONS = listOf(
            "vegetarian",
            "vegan",
            "gluten-free",
            "dairy-free",
            "high-protein",
            "low-carb",
        )
        val CUISINE_OPTIONS = listOf(
            "Italian",
            "Japanese",
            "Mexican",
            "Indian",
            "Mediterranean",
            "Thai",
        )
    }
}
