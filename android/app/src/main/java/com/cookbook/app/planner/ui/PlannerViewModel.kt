package com.cookbook.app.planner.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.planner.data.CalendarDayCell
import com.cookbook.app.planner.data.PlannedMeal
import com.cookbook.app.planner.data.PlannedRecipeSummary
import com.cookbook.app.planner.data.PlannerCalendar
import com.cookbook.app.planner.data.PlannerRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.YearMonth

data class PlannerUiState(
    val selectedDate: LocalDate = LocalDate.now(),
    val visibleMonth: YearMonth = YearMonth.now(),
    val monthExpanded: Boolean = false,
    val weekDays: List<LocalDate> = PlannerCalendar.weekDaysFor(LocalDate.now()),
    val monthWeeks: List<List<CalendarDayCell>> = PlannerCalendar.monthGridFor(YearMonth.now()),
    val mealsInRange: List<PlannedMeal> = emptyList(),
    val mealsForSelectedDate: List<PlannedMeal> = emptyList(),
    val cookbookRecipes: List<PlannedRecipeSummary> = emptyList(),
    val isRefreshing: Boolean = false,
    val isMutating: Boolean = false,
    val offlineNotice: String? = null,
    val statusMessage: String? = null,
    val errorMessage: String? = null,
)

class PlannerViewModel(
    private val repository: PlannerRepository,
    initialDate: LocalDate = LocalDate.now(),
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        PlannerUiState(
            selectedDate = initialDate,
            visibleMonth = YearMonth.from(initialDate),
            weekDays = PlannerCalendar.weekDaysFor(initialDate),
            monthWeeks = PlannerCalendar.monthGridFor(YearMonth.from(initialDate)),
        ),
    )
    val uiState: StateFlow<PlannerUiState> = _uiState.asStateFlow()

    private var observeJob: Job? = null

    init {
        observeVisibleRange()
        refreshVisibleRange()
        loadRecipeOptions()
    }

    fun selectDate(date: LocalDate) {
        val monthChanged = YearMonth.from(date) != _uiState.value.visibleMonth
        _uiState.update { state ->
            val newMonth = YearMonth.from(date)
            val newWeek = PlannerCalendar.weekDaysFor(date)
            val dateStr = date.toString()
            state.copy(
                selectedDate = date,
                visibleMonth = newMonth,
                weekDays = newWeek,
                monthWeeks = if (monthChanged) PlannerCalendar.monthGridFor(newMonth) else state.monthWeeks,
                mealsForSelectedDate = state.mealsInRange.filter { it.planDate == dateStr },
            )
        }
        if (monthChanged) {
            observeVisibleRange()
            refreshVisibleRange()
        }
    }

    fun shiftWeek(deltaWeeks: Long) {
        selectDate(_uiState.value.selectedDate.plusWeeks(deltaWeeks))
    }

    fun shiftMonth(deltaMonths: Long) {
        val nextMonth = _uiState.value.visibleMonth.plusMonths(deltaMonths)
        val clampedDay = minOf(_uiState.value.selectedDate.dayOfMonth, nextMonth.lengthOfMonth())
        selectDate(nextMonth.atDay(clampedDay))
    }

    fun toggleMonthExpanded() {
        _uiState.update { it.copy(monthExpanded = !it.monthExpanded) }
    }

    fun refreshVisibleRange() {
        val (start, end) = currentRangeBounds()
        viewModelScope.launch {
            _uiState.update { it.copy(isRefreshing = true, errorMessage = null) }
            repository.refreshRange(start, end)
                .onSuccess {
                    _uiState.update { it.copy(isRefreshing = false, offlineNotice = null) }
                }
                .onFailure {
                    _uiState.update {
                        it.copy(
                            isRefreshing = false,
                            offlineNotice = "Offline mode — showing saved Meal Planner.",
                        )
                    }
                }
        }
    }

    fun loadRecipeOptions() {
        viewModelScope.launch {
            repository.listCookbookRecipes()
                .onSuccess { recipes ->
                    _uiState.update { it.copy(cookbookRecipes = recipes) }
                }
        }
    }

    fun scheduleMeal(
        planDates: List<String>,
        mealSlot: String,
        recipeId: String,
        servingsMultiplier: Double,
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null, statusMessage = null) }
            repository.scheduleMeal(planDates, mealSlot, recipeId, servingsMultiplier)
                .onSuccess { created ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            statusMessage = "Scheduled ${created.size} meal(s).",
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            errorMessage = err.message ?: "Unable to schedule meal while offline.",
                        )
                    }
                }
        }
    }

    fun updateMeal(
        mealId: String,
        planDate: String? = null,
        mealSlot: String? = null,
        servingsMultiplier: Double? = null,
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null, statusMessage = null) }
            repository.updateMeal(mealId, planDate, mealSlot, servingsMultiplier)
                .onSuccess {
                    _uiState.update {
                        it.copy(isMutating = false, statusMessage = "Updated meal.")
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            errorMessage = err.message ?: "Unable to update meal while offline.",
                        )
                    }
                }
        }
    }

    fun removeMeal(mealId: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null, statusMessage = null) }
            repository.removeMeal(mealId)
                .onSuccess {
                    _uiState.update {
                        it.copy(isMutating = false, statusMessage = "Removed meal.")
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            errorMessage = err.message ?: "Unable to remove meal while offline.",
                        )
                    }
                }
        }
    }

    private fun currentRangeBounds(): Pair<String, String> {
        val weeks = _uiState.value.monthWeeks
        val gridStart = weeks.first().first().date
        val gridEnd = weeks.last().last().date
        return gridStart.toString() to gridEnd.toString()
    }

    private fun observeVisibleRange() {
        observeJob?.cancel()
        val (start, end) = currentRangeBounds()
        observeJob = viewModelScope.launch {
            repository.observeMealsInRange(start, end).collect { meals ->
                _uiState.update { state ->
                    val selectedStr = state.selectedDate.toString()
                    state.copy(
                        mealsInRange = meals,
                        mealsForSelectedDate = meals.filter { it.planDate == selectedStr },
                    )
                }
            }
        }
    }
}
