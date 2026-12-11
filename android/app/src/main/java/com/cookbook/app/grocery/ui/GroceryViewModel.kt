package com.cookbook.app.grocery.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.grocery.data.GroceryItem
import com.cookbook.app.grocery.data.GroceryRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class GroceryUiState(
    val items: List<GroceryItem> = emptyList(),
    val isRefreshing: Boolean = false,
    val isMutating: Boolean = false,
    val offlineNotice: String? = null,
    val statusMessage: String? = null,
    val errorMessage: String? = null,
)

class GroceryViewModel(
    private val repository: GroceryRepository,
) : ViewModel() {
    private val _uiState = MutableStateFlow(GroceryUiState())
    val uiState: StateFlow<GroceryUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            repository.observeItems().collect { items ->
                _uiState.update { it.copy(items = items) }
            }
        }
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isRefreshing = true, errorMessage = null) }
            repository.refreshFromServer()
                .onSuccess {
                    _uiState.update { it.copy(isRefreshing = false, offlineNotice = null) }
                }
                .onFailure {
                    _uiState.update {
                        it.copy(
                            isRefreshing = false,
                            offlineNotice = "Offline mode — showing saved Grocery List. Checkoffs will sync automatically.",
                        )
                    }
                }
        }
    }

    fun toggleItem(itemId: String, checked: Boolean) {
        viewModelScope.launch {
            repository.toggleItemChecked(itemId, checked)
        }
    }

    fun addManualItem(name: String, amountText: String, unit: String) {
        val trimmedName = name.trim()
        if (trimmedName.isEmpty()) {
            _uiState.update { it.copy(errorMessage = "Enter an item name.") }
            return
        }
        val parsedAmount = amountText.trim().takeIf { it.isNotEmpty() }?.toDoubleOrNull()
        if (amountText.trim().isNotEmpty() && (parsedAmount == null || parsedAmount <= 0.0)) {
            _uiState.update { it.copy(errorMessage = "Amount must be a positive number.") }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null, statusMessage = null) }
            repository.addManualItem(trimmedName, parsedAmount, unit)
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            statusMessage = "Added $trimmedName to Grocery List.",
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            errorMessage = err.message ?: "Unable to add item while offline.",
                        )
                    }
                }
        }
    }

    fun importFromMealPlan(startDate: String, endDate: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null, statusMessage = null) }
            repository.importFromMealPlan(startDate, endDate)
                .onSuccess { batch ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            statusMessage = "Imported ${batch.addedCount} new, ${batch.updatedCount} updated items.",
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            errorMessage = err.message ?: "Unable to import meals while offline.",
                        )
                    }
                }
        }
    }

    fun deleteItem(itemId: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null) }
            repository.deleteItem(itemId)
                .onSuccess { _uiState.update { it.copy(isMutating = false) } }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            errorMessage = err.message ?: "Unable to delete item while offline.",
                        )
                    }
                }
        }
    }

    fun clearChecked() {
        viewModelScope.launch {
            _uiState.update { it.copy(isMutating = true, errorMessage = null, statusMessage = null) }
            repository.clearChecked()
                .onSuccess { count ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            statusMessage = "Cleared $count checked items.",
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isMutating = false,
                            errorMessage = err.message ?: "Unable to clear checked items while offline.",
                        )
                    }
                }
        }
    }
}
