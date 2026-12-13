package com.cookbook.app.health.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.health.data.DailyMacroTotals
import com.cookbook.app.health.data.HealthRepository
import com.cookbook.app.health.data.NutritionGoal
import com.cookbook.app.planner.data.PlannedMeal
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate

data class HealthUiState(
    val selectedDate: LocalDate = LocalDate.now(),
    val goal: NutritionGoal? = null,
    val mealsForDate: List<PlannedMeal> = emptyList(),
    val dailyTotals: DailyMacroTotals = DailyMacroTotals(),
    val isRefreshing: Boolean = false,
    val isSaving: Boolean = false,
    val offlineNotice: String? = null,
    val statusMessage: String? = null,
    val errorMessage: String? = null,
)

class HealthViewModel(
    private val repository: HealthRepository,
    initialDate: LocalDate = LocalDate.now(),
) : ViewModel() {

    private val _uiState = MutableStateFlow(HealthUiState(selectedDate = initialDate))
    val uiState: StateFlow<HealthUiState> = _uiState.asStateFlow()

    private var mealsJob: Job? = null

    init {
        viewModelScope.launch {
            repository.observeGoal().collect { goal ->
                _uiState.update { it.copy(goal = goal) }
            }
        }
        observeMealsForSelectedDate()
        refresh()
    }

    fun selectDate(date: LocalDate) {
        _uiState.update { it.copy(selectedDate = date) }
        observeMealsForSelectedDate()
    }

    fun shiftDay(deltaDays: Long) {
        selectDate(_uiState.value.selectedDate.plusDays(deltaDays))
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isRefreshing = true, errorMessage = null) }
            repository.refreshGoal()
                .onSuccess {
                    _uiState.update { it.copy(isRefreshing = false, offlineNotice = null) }
                }
                .onFailure {
                    _uiState.update {
                        it.copy(
                            isRefreshing = false,
                            offlineNotice = "Offline mode — showing saved Nutrition Goal and Meal totals.",
                        )
                    }
                }
        }
    }

    fun saveGoal(
        caloriesText: String,
        proteinText: String,
        carbsText: String,
        fatText: String,
        sugarText: String,
    ) {
        val calories = parseNonNegative(caloriesText)
        val protein = parseNonNegative(proteinText)
        val carbs = parseNonNegative(carbsText)
        val fat = parseNonNegative(fatText)
        val sugar = parseNonNegative(sugarText)
        if (calories == null || protein == null || carbs == null || fat == null || sugar == null) {
            _uiState.update {
                it.copy(errorMessage = "All Nutrition Goal targets must be non-negative numbers.")
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSaving = true, errorMessage = null, statusMessage = null) }
            repository.saveGoal(calories, protein, carbs, fat, sugar)
                .onSuccess {
                    _uiState.update {
                        it.copy(isSaving = false, statusMessage = "Saved Nutrition Goal targets.")
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            errorMessage = err.message ?: "Unable to save Nutrition Goal while offline.",
                        )
                    }
                }
        }
    }

    private fun observeMealsForSelectedDate() {
        mealsJob?.cancel()
        val dateStr = _uiState.value.selectedDate.toString()
        mealsJob = viewModelScope.launch {
            repository.observeMealsForDate(dateStr).collect { meals ->
                _uiState.update {
                    it.copy(
                        mealsForDate = meals,
                        dailyTotals = DailyMacroTotals.fromMeals(meals),
                    )
                }
            }
        }
    }

    private fun parseNonNegative(raw: String): Double? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return 0.0
        val value = trimmed.toDoubleOrNull() ?: return null
        return value.takeIf { it >= 0.0 && it.isFinite() }
    }
}
