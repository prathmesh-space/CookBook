package com.cookbook.app.cookbook.ui

import com.cookbook.app.cookbook.data.CookbookRepository
import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.CookbookCounts
import com.cookbook.app.cookbook.domain.CookbookSourceFilter
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeNote
import com.cookbook.app.cookbook.domain.canPublishToCatalog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class CookbookUiState(
    val allRecipes: List<Recipe> = emptyList(),
    val filteredRecipes: List<Recipe> = emptyList(),
    val counts: CookbookCounts = CookbookCounts(),
    val searchQuery: String = "",
    val sourceFilter: CookbookSourceFilter = CookbookSourceFilter.All,
    val favoritesOnly: Boolean = false,
    val isRefreshing: Boolean = false,
    val isOffline: Boolean = false,
    val statusMessage: String? = null,
    val errorMessage: String? = null,
    val selectedRecipeId: String? = null,
    val selectedRecipe: Recipe? = null,
    val selectedNote: RecipeNote? = null,
    val selectedCookLogs: List<CookLog> = emptyList(),
    val isMutating: Boolean = false,
)

private data class CookbookFilterState(
    val searchQuery: String = "",
    val sourceFilter: CookbookSourceFilter = CookbookSourceFilter.All,
    val favoritesOnly: Boolean = false,
    val isRefreshing: Boolean = false,
    val isOffline: Boolean = false,
    val isMutating: Boolean = false,
    val statusMessage: String? = null,
    val errorMessage: String? = null,
)

@OptIn(ExperimentalCoroutinesApi::class)
class CookbookStateHolder(
    private val repository: CookbookRepository,
    private val scope: CoroutineScope,
) {
    private val filterState = MutableStateFlow(CookbookFilterState())
    private val selectedRecipeId = MutableStateFlow<String?>(null)

    private val selectedRecipeFlow = selectedRecipeId.flatMapLatest { id ->
        if (id == null) flowOf(null) else repository.observeRecipe(id)
    }

    private val selectedNoteFlow = selectedRecipeId.flatMapLatest { id ->
        if (id == null) flowOf(null) else repository.observeNote(id)
    }

    private val selectedCookLogsFlow = selectedRecipeId.flatMapLatest { id ->
        if (id == null) flowOf(emptyList()) else repository.observeCookLogs(id)
    }

    val state: StateFlow<CookbookUiState> = combine(
        repository.observeRecipes(),
        filterState,
        selectedRecipeId,
        selectedRecipeFlow,
        selectedNoteFlow,
        selectedCookLogsFlow,
    ) { values ->
        @Suppress("UNCHECKED_CAST")
        val recipes = values[0] as List<Recipe>
        val filters = values[1] as CookbookFilterState
        val selectedId = values[2] as String?
        val selectedRecipe = values[3] as Recipe?
        val selectedNote = values[4] as RecipeNote?
        @Suppress("UNCHECKED_CAST")
        val selectedLogs = values[5] as List<CookLog>

        val counts = computeCounts(recipes)
        val filtered = filterRecipes(
            recipes = recipes,
            query = filters.searchQuery,
            sourceFilter = filters.sourceFilter,
            favoritesOnly = filters.favoritesOnly,
        )

        CookbookUiState(
            allRecipes = recipes,
            filteredRecipes = filtered,
            counts = counts,
            searchQuery = filters.searchQuery,
            sourceFilter = filters.sourceFilter,
            favoritesOnly = filters.favoritesOnly,
            isRefreshing = filters.isRefreshing,
            isOffline = filters.isOffline,
            statusMessage = filters.statusMessage,
            errorMessage = filters.errorMessage,
            selectedRecipeId = selectedId,
            selectedRecipe = selectedRecipe,
            selectedNote = selectedNote,
            selectedCookLogs = selectedLogs,
            isMutating = filters.isMutating,
        )
    }.stateIn(
        scope = scope,
        started = SharingStarted.Eagerly,
        initialValue = CookbookUiState(),
    )

    fun refresh() {
        scope.launch {
            filterState.value = filterState.value.copy(
                isRefreshing = true,
                errorMessage = null,
            )
            val result = repository.refreshCookbook()
            filterState.value = filterState.value.copy(
                isRefreshing = false,
                isOffline = result.isFailure,
                errorMessage = result.exceptionOrNull()?.let {
                    if (state.value.allRecipes.isNotEmpty()) null else "Offline — unable to load Cookbook."
                },
            )
        }
    }

    fun selectRecipe(recipeId: String) {
        selectedRecipeId.value = recipeId
        filterState.value = filterState.value.copy(statusMessage = null, errorMessage = null)
        scope.launch {
            val result = repository.refreshRecipeDetail(recipeId)
            filterState.value = filterState.value.copy(
                isOffline = result.isFailure,
            )
        }
    }

    fun clearSelection() {
        selectedRecipeId.value = null
        filterState.value = filterState.value.copy(statusMessage = null, errorMessage = null)
    }

    fun setSearchQuery(query: String) {
        filterState.value = filterState.value.copy(searchQuery = query)
    }

    fun setSourceFilter(source: CookbookSourceFilter) {
        filterState.value = filterState.value.copy(sourceFilter = source)
    }

    fun toggleFavoritesOnly() {
        filterState.value = filterState.value.copy(favoritesOnly = !filterState.value.favoritesOnly)
    }

    fun toggleFavorite(recipe: Recipe) {
        scope.launch {
            filterState.value = filterState.value.copy(isMutating = true, errorMessage = null)
            val result = repository.setFavorite(recipe.id, !recipe.isFavorite)
            filterState.value = filterState.value.copy(
                isMutating = false,
                isOffline = result.isFailure,
                errorMessage = result.exceptionOrNull()?.let {
                    "Connect to the internet to update favorites."
                },
            )
        }
    }

    fun savePrivateNote(recipeId: String, text: String) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) {
            deletePrivateNote(recipeId)
            return
        }
        scope.launch {
            filterState.value = filterState.value.copy(
                isMutating = true,
                statusMessage = null,
                errorMessage = null,
            )
            val result = repository.savePrivateNote(recipeId, trimmed)
            filterState.value = filterState.value.copy(
                isMutating = false,
                isOffline = result.isFailure,
                statusMessage = if (result.isSuccess) "Private Note saved." else null,
                errorMessage = result.exceptionOrNull()?.let {
                    "Private Note edits require an internet connection."
                },
            )
        }
    }

    fun deletePrivateNote(recipeId: String) {
        scope.launch {
            filterState.value = filterState.value.copy(
                isMutating = true,
                statusMessage = null,
                errorMessage = null,
            )
            val result = repository.deletePrivateNote(recipeId)
            filterState.value = filterState.value.copy(
                isMutating = false,
                isOffline = result.isFailure,
                statusMessage = if (result.isSuccess) "Private Note cleared." else null,
                errorMessage = result.exceptionOrNull()?.let {
                    "Private Note changes require an internet connection."
                },
            )
        }
    }

    fun addCookLog(recipeId: String, note: String?) {
        scope.launch {
            filterState.value = filterState.value.copy(
                isMutating = true,
                statusMessage = null,
                errorMessage = null,
            )
            val result = repository.addCookLog(recipeId, note)
            filterState.value = filterState.value.copy(
                isMutating = false,
                isOffline = result.isFailure,
                statusMessage = if (result.isSuccess) "Cook Log recorded!" else null,
                errorMessage = result.exceptionOrNull()?.let {
                    "Recording a Cook Log requires an internet connection."
                },
            )
        }
    }

    fun deleteCookLog(recipeId: String, logId: String) {
        scope.launch {
            filterState.value = filterState.value.copy(
                isMutating = true,
                statusMessage = null,
                errorMessage = null,
            )
            val result = repository.deleteCookLog(recipeId, logId)
            filterState.value = filterState.value.copy(
                isMutating = false,
                isOffline = result.isFailure,
                statusMessage = if (result.isSuccess) "Cook Log deleted." else null,
                errorMessage = result.exceptionOrNull()?.let {
                    "Deleting a Cook Log requires an internet connection."
                },
            )
        }
    }

    fun setPublished(recipe: Recipe, isPublic: Boolean) {
        if (isPublic && !recipe.canPublishToCatalog()) {
            filterState.value = filterState.value.copy(
                statusMessage = null,
                errorMessage = "Imported or saved recipes stay private. Adapt as a Variation to publish.",
            )
            return
        }
        scope.launch {
            filterState.value = filterState.value.copy(
                isMutating = true,
                statusMessage = null,
                errorMessage = null,
            )
            val result = repository.setPublished(recipe.id, isPublic)
            filterState.value = filterState.value.copy(
                isMutating = false,
                statusMessage = if (result.isSuccess) {
                    if (isPublic) "Published to Catalog!" else "Unpublished from Catalog."
                } else {
                    null
                },
                errorMessage = result.exceptionOrNull()?.message,
            )
        }
    }

    fun onRecipeSaved(recipe: Recipe, message: String = "Recipe saved to Cookbook.") {
        selectedRecipeId.value = recipe.id
        filterState.value = filterState.value.copy(
            statusMessage = message,
            errorMessage = null,
        )
    }

    private fun computeCounts(recipes: List<Recipe>): CookbookCounts {
        return CookbookCounts(
            all = recipes.size,
            savedCopy = recipes.count { it.source == "saved_copy" },
            custom = recipes.count { it.source == "custom" },
            ai = recipes.count { it.source == "ai" },
            imported = recipes.count { it.source == "imported" },
            favorites = recipes.count { it.isFavorite },
        )
    }

    private fun filterRecipes(
        recipes: List<Recipe>,
        query: String,
        sourceFilter: CookbookSourceFilter,
        favoritesOnly: Boolean,
    ): List<Recipe> {
        val tokens = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        return recipes.filter { recipe ->
            if (favoritesOnly && !recipe.isFavorite) return@filter false
            if (sourceFilter != CookbookSourceFilter.All && recipe.source != sourceFilter.apiValue) {
                return@filter false
            }
            if (tokens.isEmpty()) return@filter true
            val haystack = buildString {
                append(recipe.title.lowercase()).append(' ')
                append(recipe.summary.lowercase()).append(' ')
                recipe.cuisines.forEach { append(it.lowercase()).append(' ') }
                recipe.dietTags.forEach { append(it.lowercase()).append(' ') }
            }
            tokens.all { token -> haystack.contains(token) }
        }
    }
}
