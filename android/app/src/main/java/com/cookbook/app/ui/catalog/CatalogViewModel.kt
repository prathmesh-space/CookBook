package com.cookbook.app.ui.catalog

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.data.remote.CatalogRepository
import com.cookbook.app.domain.model.CatalogFacets
import com.cookbook.app.domain.model.CatalogQuery
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.domain.scaling.CulinaryScaling
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CatalogUiState(
    val query: String = "",
    val selectedDiets: Set<String> = emptySet(),
    val selectedCuisines: Set<String> = emptySet(),
    val selectedIntolerances: Set<String> = emptySet(),
    val selectedMealSlots: Set<MealSlot> = emptySet(),
    val items: List<Recipe> = emptyList(),
    val facets: CatalogFacets = CatalogFacets(),
    val page: Int = 1,
    val totalPages: Int = 1,
    val totalCount: Int = 0,
    val isLoading: Boolean = false,
    val isLoadingMore: Boolean = false,
    val errorMessage: String? = null,
    val selectedRecipe: Recipe? = null,
    val isLoadingDetail: Boolean = false,
    val detailError: String? = null,
    val targetServings: Int = 1,
    val isSavingToCookbook: Boolean = false,
    val saveSuccessMessage: String? = null,
    val saveErrorMessage: String? = null,
    val savedCopyId: String? = null,
) {
    val hasActiveFilters: Boolean
        get() = query.isNotBlank() ||
            selectedDiets.isNotEmpty() ||
            selectedCuisines.isNotEmpty() ||
            selectedIntolerances.isNotEmpty() ||
            selectedMealSlots.isNotEmpty()

    val canLoadMore: Boolean
        get() = !isLoading && !isLoadingMore && page < totalPages
}

class CatalogViewModel(
    private val catalogRepository: CatalogRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(CatalogUiState())
    val uiState: StateFlow<CatalogUiState> = _uiState.asStateFlow()

    private var hasLoadedOnce = false

    fun ensureLoaded() {
        if (!hasLoadedOnce && _uiState.value.items.isEmpty() && !_uiState.value.isLoading) {
            refresh()
        }
    }

    fun refresh() {
        hasLoadedOnce = true
        fetchPage(page = 1, append = false)
    }

    fun onQueryChange(newQuery: String) {
        _uiState.update { it.copy(query = newQuery) }
    }

    fun submitSearch() {
        hasLoadedOnce = true
        fetchPage(page = 1, append = false)
    }

    fun toggleDiet(diet: String) {
        _uiState.update { state ->
            val next = if (diet in state.selectedDiets) state.selectedDiets - diet else state.selectedDiets + diet
            state.copy(selectedDiets = next)
        }
        fetchPage(page = 1, append = false)
    }

    fun toggleCuisine(cuisine: String) {
        _uiState.update { state ->
            val next = if (cuisine in state.selectedCuisines) state.selectedCuisines - cuisine else state.selectedCuisines + cuisine
            state.copy(selectedCuisines = next)
        }
        fetchPage(page = 1, append = false)
    }

    fun toggleIntolerance(intolerance: String) {
        _uiState.update { state ->
            val next = if (intolerance in state.selectedIntolerances) {
                state.selectedIntolerances - intolerance
            } else {
                state.selectedIntolerances + intolerance
            }
            state.copy(selectedIntolerances = next)
        }
        fetchPage(page = 1, append = false)
    }

    fun toggleMealSlot(slot: MealSlot) {
        _uiState.update { state ->
            val next = if (slot in state.selectedMealSlots) {
                state.selectedMealSlots - slot
            } else {
                state.selectedMealSlots + slot
            }
            state.copy(selectedMealSlots = next)
        }
        fetchPage(page = 1, append = false)
    }

    fun clearFilters() {
        _uiState.update {
            it.copy(
                query = "",
                selectedDiets = emptySet(),
                selectedCuisines = emptySet(),
                selectedIntolerances = emptySet(),
                selectedMealSlots = emptySet(),
            )
        }
        fetchPage(page = 1, append = false)
    }

    fun loadNextPage() {
        val state = _uiState.value
        if (!state.canLoadMore) return
        fetchPage(page = state.page + 1, append = true)
    }

    fun openRecipe(recipe: Recipe) {
        _uiState.update {
            it.copy(
                selectedRecipe = recipe,
                isLoadingDetail = false,
                detailError = null,
                targetServings = CulinaryScaling.clampServings(recipe.servings),
                isSavingToCookbook = false,
                saveSuccessMessage = null,
                saveErrorMessage = null,
                savedCopyId = null,
            )
        }
    }

    fun openRecipeById(recipeId: String) {
        val existing = _uiState.value.items.firstOrNull { it.id == recipeId }
        if (existing != null && existing.ingredients.isNotEmpty() && existing.instructions.isNotEmpty()) {
            openRecipe(existing)
            return
        }

        _uiState.update {
            it.copy(
                selectedRecipe = existing,
                isLoadingDetail = true,
                detailError = null,
                targetServings = CulinaryScaling.clampServings(existing?.servings ?: 1),
                isSavingToCookbook = false,
                saveSuccessMessage = null,
                saveErrorMessage = null,
                savedCopyId = null,
            )
        }

        viewModelScope.launch {
            catalogRepository.getCatalogRecipe(recipeId)
                .onSuccess { recipe ->
                    _uiState.update {
                        it.copy(
                            selectedRecipe = recipe,
                            isLoadingDetail = false,
                            detailError = null,
                            targetServings = CulinaryScaling.clampServings(recipe.servings),
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isLoadingDetail = false,
                            detailError = error.message ?: "Could not load recipe details.",
                        )
                    }
                }
        }
    }

    fun closeRecipeDetail() {
        _uiState.update {
            it.copy(
                selectedRecipe = null,
                isLoadingDetail = false,
                detailError = null,
                isSavingToCookbook = false,
                saveSuccessMessage = null,
                saveErrorMessage = null,
                savedCopyId = null,
            )
        }
    }

    fun setTargetServings(servings: Int) {
        _uiState.update {
            it.copy(targetServings = CulinaryScaling.clampServings(servings))
        }
    }

    fun saveSelectedToCookbook() {
        val recipe = _uiState.value.selectedRecipe ?: return
        if (_uiState.value.isSavingToCookbook) return

        _uiState.update {
            it.copy(
                isSavingToCookbook = true,
                saveSuccessMessage = null,
                saveErrorMessage = null,
            )
        }

        viewModelScope.launch {
            catalogRepository.saveToCookbook(recipe.id)
                .onSuccess { savedCopy ->
                    _uiState.update {
                        it.copy(
                            isSavingToCookbook = false,
                            savedCopyId = savedCopy.id,
                            saveSuccessMessage = "Saved \"${savedCopy.title}\" to your Cookbook as an independent snapshot copy.",
                            saveErrorMessage = null,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isSavingToCookbook = false,
                            saveErrorMessage = error.message ?: "Could not save recipe to Cookbook.",
                        )
                    }
                }
        }
    }

    private fun fetchPage(page: Int, append: Boolean) {
        val snapshot = _uiState.value
        _uiState.update {
            if (append) {
                it.copy(isLoadingMore = true, errorMessage = null)
            } else {
                it.copy(isLoading = true, isLoadingMore = false, errorMessage = null)
            }
        }

        val query = CatalogQuery(
            query = snapshot.query,
            diets = snapshot.selectedDiets.sorted(),
            intolerances = snapshot.selectedIntolerances.sorted(),
            cuisines = snapshot.selectedCuisines.sorted(),
            mealSlots = snapshot.selectedMealSlots.sortedBy { it.ordinal },
            page = page,
            pageSize = 12,
            mode = "search",
        )

        viewModelScope.launch {
            catalogRepository.queryCatalog(query)
                .onSuccess { result ->
                    _uiState.update { current ->
                        val merged = if (append) {
                            val seen = current.items.map { it.id }.toHashSet()
                            current.items + result.items.filter { it.id !in seen }
                        } else {
                            result.items
                        }
                        current.copy(
                            items = merged,
                            facets = result.facets,
                            page = result.page,
                            totalPages = maxOf(result.totalPages, 1),
                            totalCount = result.totalCount,
                            isLoading = false,
                            isLoadingMore = false,
                            errorMessage = null,
                        )
                    }
                }
                .onFailure { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isLoadingMore = false,
                            errorMessage = error.message ?: "Failed to load catalog recipes.",
                        )
                    }
                }
        }
    }
}
