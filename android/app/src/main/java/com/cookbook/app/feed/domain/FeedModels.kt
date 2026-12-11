package com.cookbook.app.feed.domain

import com.cookbook.app.domain.model.Recipe
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class FeedSort(val apiValue: String, val label: String) {
    @SerialName("newest")
    Newest("newest", "Newest"),
    @SerialName("most_liked")
    MostLiked("most_liked", "Most Liked"),
}

@Serializable
data class FeedCreatorSummary(
    val username: String? = null,
    val displayName: String = "CookBook Chef",
    val avatarUrl: String? = null,
)

@Serializable
data class FeedRecipeItem(
    val recipe: Recipe,
    val creator: FeedCreatorSummary = FeedCreatorSummary(),
    val likeCount: Int = 0,
    val likedByMe: Boolean = false,
    val commentCount: Int = 0,
)

@Serializable
data class FeedPageResult(
    val items: List<FeedRecipeItem> = emptyList(),
    val totalCount: Int = 0,
    val page: Int = 1,
    val pageSize: Int = 12,
    val totalPages: Int = 0,
    val sort: FeedSort = FeedSort.Newest,
)

@Serializable
data class RecipeLiker(
    val userId: String,
    val username: String? = null,
    val displayName: String = "",
    val avatarUrl: String? = null,
    val createdAt: String = "",
)

@Serializable
data class RecipeLikesSummary(
    val recipeId: String,
    val likeCount: Int = 0,
    val likedByMe: Boolean = false,
    val likedBy: List<RecipeLiker> = emptyList(),
)

@Serializable
data class RecipeComment(
    val id: String,
    val recipeId: String,
    val userId: String,
    val username: String = "",
    val displayName: String = "",
    val avatarUrl: String? = null,
    val body: String,
    val createdAt: String = "",
    val updatedAt: String = "",
)
