package com.cookbook.app.feed.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.feed.data.FeedRepository
import com.cookbook.app.feed.domain.FeedRecipeItem
import com.cookbook.app.feed.domain.FeedSort
import com.cookbook.app.feed.domain.RecipeComment
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class FeedUiState(
    val items: List<FeedRecipeItem> = emptyList(),
    val sort: FeedSort = FeedSort.Newest,
    val page: Int = 1,
    val totalPages: Int = 0,
    val isLoading: Boolean = false,
    val isLoadingMore: Boolean = false,
    val activeCommentItem: FeedRecipeItem? = null,
    val activeComments: List<RecipeComment> = emptyList(),
    val isLoadingComments: Boolean = false,
    val isSubmittingComment: Boolean = false,
    val commentDraft: String = "",
    val errorMessage: String? = null,
) {
    val hasMorePages: Boolean
        get() = page < totalPages
}

class FeedViewModel(
    private val repository: FeedRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(FeedUiState())
    val uiState: StateFlow<FeedUiState> = _uiState.asStateFlow()

    fun refresh() {
        val sort = _uiState.value.sort
        _uiState.update { it.copy(isLoading = true, errorMessage = null) }
        viewModelScope.launch {
            repository.queryFeed(sort = sort, page = 1).fold(
                onSuccess = { result ->
                    _uiState.update {
                        it.copy(
                            items = result.items,
                            page = result.page,
                            totalPages = result.totalPages,
                            sort = result.sort,
                            isLoading = false,
                            errorMessage = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = error.message ?: "Unable to load Feed.",
                        )
                    }
                },
            )
        }
    }

    fun loadNextPage() {
        val state = _uiState.value
        if (state.isLoading || state.isLoadingMore || !state.hasMorePages) return
        val nextPage = state.page + 1
        _uiState.update { it.copy(isLoadingMore = true, errorMessage = null) }
        viewModelScope.launch {
            repository.queryFeed(sort = state.sort, page = nextPage).fold(
                onSuccess = { result ->
                    _uiState.update { current ->
                        val existingIds = current.items.mapTo(mutableSetOf()) { it.recipe.id }
                        val appended = result.items.filter { it.recipe.id !in existingIds }
                        current.copy(
                            items = current.items + appended,
                            page = result.page,
                            totalPages = result.totalPages,
                            isLoadingMore = false,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isLoadingMore = false,
                            errorMessage = error.message ?: "Unable to load more recipes.",
                        )
                    }
                },
            )
        }
    }

    fun setSort(sort: FeedSort) {
        if (_uiState.value.sort == sort) return
        _uiState.update { it.copy(sort = sort) }
        refresh()
    }

    fun toggleLike(recipeId: String) {
        val currentItem = _uiState.value.items.firstOrNull { it.recipe.id == recipeId } ?: return
        val targetLiked = !currentItem.likedByMe
        viewModelScope.launch {
            repository.setRecipeLiked(recipeId, targetLiked).fold(
                onSuccess = { summary ->
                    _uiState.update { state ->
                        state.copy(
                            items = state.items.map { item ->
                                if (item.recipe.id == recipeId) {
                                    item.copy(
                                        likeCount = summary.likeCount,
                                        likedByMe = summary.likedByMe,
                                    )
                                } else {
                                    item
                                }
                            },
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(errorMessage = error.message ?: "Could not update like.")
                    }
                },
            )
        }
    }

    fun openComments(item: FeedRecipeItem) {
        _uiState.update {
            it.copy(
                activeCommentItem = item,
                activeComments = emptyList(),
                isLoadingComments = true,
                commentDraft = "",
                errorMessage = null,
            )
        }
        viewModelScope.launch {
            repository.listComments(item.recipe.id).fold(
                onSuccess = { comments ->
                    _uiState.update {
                        it.copy(
                            activeComments = comments,
                            isLoadingComments = false,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isLoadingComments = false,
                            errorMessage = error.message ?: "Could not load comments.",
                        )
                    }
                },
            )
        }
    }

    fun closeComments() {
        _uiState.update {
            it.copy(
                activeCommentItem = null,
                activeComments = emptyList(),
                commentDraft = "",
            )
        }
    }

    fun updateCommentDraft(value: String) {
        _uiState.update { it.copy(commentDraft = value) }
    }

    fun submitComment() {
        val targetItem = _uiState.value.activeCommentItem ?: return
        val trimmed = _uiState.value.commentDraft.trim()
        if (trimmed.isEmpty() || _uiState.value.isSubmittingComment) return
        _uiState.update { it.copy(isSubmittingComment = true, errorMessage = null) }
        viewModelScope.launch {
            repository.createComment(targetItem.recipe.id, trimmed).fold(
                onSuccess = { created ->
                    _uiState.update { state ->
                        val updatedComments = state.activeComments + created
                        state.copy(
                            activeComments = updatedComments,
                            commentDraft = "",
                            isSubmittingComment = false,
                            items = state.items.map { item ->
                                if (item.recipe.id == targetItem.recipe.id) {
                                    item.copy(commentCount = item.commentCount + 1)
                                } else {
                                    item
                                }
                            },
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isSubmittingComment = false,
                            errorMessage = error.message ?: "Could not post comment.",
                        )
                    }
                },
            )
        }
    }

    fun deleteComment(commentId: String) {
        val targetItem = _uiState.value.activeCommentItem ?: return
        viewModelScope.launch {
            repository.deleteComment(targetItem.recipe.id, commentId).fold(
                onSuccess = {
                    _uiState.update { state ->
                        state.copy(
                            activeComments = state.activeComments.filterNot { it.id == commentId },
                            items = state.items.map { item ->
                                if (item.recipe.id == targetItem.recipe.id) {
                                    item.copy(commentCount = (item.commentCount - 1).coerceAtLeast(0))
                                } else {
                                    item
                                }
                            },
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(errorMessage = error.message ?: "Could not delete comment.")
                    }
                },
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    companion object {
        fun buildShareText(item: FeedRecipeItem, webOrigin: String = "https://cookbook.app"): String {
            val base = webOrigin.trimEnd('/')
            val summary = item.recipe.summary.takeIf { it.isNotBlank() }?.let { "\n$it" }.orEmpty()
            return "${item.recipe.title}$summary\n$base/catalog/${item.recipe.id}"
        }
    }
}
