package com.cookbook.app.feed.data

import com.cookbook.app.feed.domain.FeedPageResult
import com.cookbook.app.feed.domain.FeedSort
import com.cookbook.app.feed.domain.RecipeComment
import com.cookbook.app.feed.domain.RecipeLikesSummary
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import kotlinx.serialization.Serializable

interface FeedRepository {
    suspend fun queryFeed(sort: FeedSort, page: Int, pageSize: Int = 12): Result<FeedPageResult>
    suspend fun setRecipeLiked(recipeId: String, liked: Boolean): Result<RecipeLikesSummary>
    suspend fun listComments(recipeId: String): Result<List<RecipeComment>>
    suspend fun createComment(recipeId: String, body: String): Result<RecipeComment>
    suspend fun deleteComment(recipeId: String, commentId: String): Result<Unit>
}

@Serializable
private data class CommentsEnvelope(val comments: List<RecipeComment> = emptyList())

@Serializable
private data class CommentEnvelope(val comment: RecipeComment)

@Serializable
private data class CreateCommentBody(val body: String)

class HttpFeedRepository(
    private val httpClient: HttpClient,
) : FeedRepository {

    override suspend fun queryFeed(
        sort: FeedSort,
        page: Int,
        pageSize: Int,
    ): Result<FeedPageResult> = runCatching {
        val response = httpClient.get("api/feed") {
            parameter("sort", sort.apiValue)
            parameter("page", page)
            parameter("pageSize", pageSize)
        }
        if (!response.status.isSuccess()) {
            error("Feed request failed (${response.status.value}).")
        }
        response.body<FeedPageResult>()
    }

    override suspend fun setRecipeLiked(
        recipeId: String,
        liked: Boolean,
    ): Result<RecipeLikesSummary> = runCatching {
        val response = if (liked) {
            httpClient.post("api/recipes/$recipeId/likes")
        } else {
            httpClient.delete("api/recipes/$recipeId/likes")
        }
        if (!response.status.isSuccess()) {
            error("Could not update like (${response.status.value}).")
        }
        response.body<RecipeLikesSummary>()
    }

    override suspend fun listComments(recipeId: String): Result<List<RecipeComment>> = runCatching {
        val response = httpClient.get("api/recipes/$recipeId/comments")
        if (!response.status.isSuccess()) {
            error("Could not load comments (${response.status.value}).")
        }
        response.body<CommentsEnvelope>().comments
    }

    override suspend fun createComment(
        recipeId: String,
        body: String,
    ): Result<RecipeComment> = runCatching {
        val response = httpClient.post("api/recipes/$recipeId/comments") {
            contentType(ContentType.Application.Json)
            setBody(CreateCommentBody(body = body.trim()))
        }
        if (!response.status.isSuccess()) {
            error("Could not post comment (${response.status.value}).")
        }
        response.body<CommentEnvelope>().comment
    }

    override suspend fun deleteComment(
        recipeId: String,
        commentId: String,
    ): Result<Unit> = runCatching {
        val response = httpClient.delete("api/recipes/$recipeId/comments/$commentId")
        if (!response.status.isSuccess()) {
            error("Could not delete comment (${response.status.value}).")
        }
    }
}
