package com.cookbook.app.cookbook.data

import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.CookbookResult
import com.cookbook.app.cookbook.domain.CookbookSourceFilter
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeNote
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import kotlinx.serialization.Serializable

@Serializable
private data class RecipeEnvelope(val recipe: Recipe)

@Serializable
private data class NoteEnvelope(val note: RecipeNote? = null)

@Serializable
private data class UpsertNoteBody(val note: String)

@Serializable
private data class CookLogsEnvelope(
    val logs: List<CookLog> = emptyList(),
    val totalCount: Int = 0,
)

@Serializable
private data class CookLogEnvelope(val log: CookLog)

@Serializable
private data class CreateCookLogBody(val note: String? = null)

@Serializable
private data class FavoriteBody(val isFavorite: Boolean)

class CookbookApiClient(private val client: HttpClient) {

    suspend fun getCookbook(
        query: String? = null,
        source: CookbookSourceFilter = CookbookSourceFilter.All,
        favoritesOnly: Boolean = false,
    ): CookbookResult {
        return client.get("api/cookbook") {
            if (!query.isNullOrBlank()) parameter("query", query.trim())
            if (source != CookbookSourceFilter.All) parameter("source", source.apiValue)
            if (favoritesOnly) parameter("favoritesOnly", "true")
        }.body()
    }

    suspend fun getCookbookRecipe(recipeId: String): Recipe {
        return client.get("api/cookbook/$recipeId").body<RecipeEnvelope>().recipe
    }

    suspend fun setFavorite(recipeId: String, isFavorite: Boolean): Recipe {
        return client.patch("api/cookbook/$recipeId") {
            contentType(ContentType.Application.Json)
            setBody(FavoriteBody(isFavorite))
        }.body<RecipeEnvelope>().recipe
    }

    suspend fun getPrivateNote(recipeId: String): RecipeNote? {
        return client.get("api/recipes/$recipeId/notes").body<NoteEnvelope>().note
    }

    suspend fun upsertPrivateNote(recipeId: String, note: String): RecipeNote {
        return client.put("api/recipes/$recipeId/notes") {
            contentType(ContentType.Application.Json)
            setBody(UpsertNoteBody(note))
        }.body<NoteEnvelope>().note
            ?: error("Server returned empty Private Note.")
    }

    suspend fun deletePrivateNote(recipeId: String) {
        client.delete("api/recipes/$recipeId/notes")
    }

    suspend fun getCookLogs(recipeId: String): List<CookLog> {
        return client.get("api/recipes/$recipeId/cook-logs").body<CookLogsEnvelope>().logs
    }

    suspend fun createCookLog(recipeId: String, note: String?): CookLog {
        return client.post("api/recipes/$recipeId/cook-logs") {
            contentType(ContentType.Application.Json)
            setBody(CreateCookLogBody(note = note?.trim()?.takeIf { it.isNotEmpty() }))
        }.body<CookLogEnvelope>().log
    }

    suspend fun deleteCookLog(recipeId: String, logId: String) {
        client.delete("api/recipes/$recipeId/cook-logs/$logId")
    }
}
