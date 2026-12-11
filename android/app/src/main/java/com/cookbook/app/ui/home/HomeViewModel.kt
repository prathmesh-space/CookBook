package com.cookbook.app.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.data.remote.HomeRepository
import com.cookbook.app.domain.model.PlannedMeal
import com.cookbook.app.domain.model.Recipe
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate

data class HomeUiState(
    val isSignedIn: Boolean = false,
    val localDate: String = LocalDate.now().toString(),
    val todayMeals: List<PlannedMeal> = emptyList(),
    val catalogPicks: List<Recipe> = emptyList(),
    val isLoading: Boolean = false,
    val errorMessage: String? = null,
)

class HomeViewModel(
    private val homeRepository: HomeRepository,
    private val dateProvider: () -> LocalDate = { LocalDate.now() },
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        HomeUiState(localDate = dateProvider().toString()),
    )
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    fun load(isSignedIn: Boolean) {
        val today = dateProvider().toString()
        _uiState.update {
            it.copy(
                isSignedIn = isSignedIn,
                localDate = today,
                isLoading = true,
                errorMessage = null,
            )
        }
        viewModelScope.launch {
            homeRepository.loadHomeSnapshot(localDate = today, isSignedIn = isSignedIn)
                .onSuccess { snapshot ->
                    _uiState.update {
                        it.copy(
                            todayMeals = snapshot.todayMeals,
                            catalogPicks = snapshot.catalogPicks,
                            isLoading = false,
                            errorMessage = null,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = error.message ?: "Unable to load kitchen overview.",
                        )
                    }
                }
        }
    }
}
