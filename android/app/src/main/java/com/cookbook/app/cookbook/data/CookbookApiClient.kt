package com.cookbook.app.cookbook.data

import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.CookbookResult
import com.cookbook.app.cookbook.domain.CookbookSourceFilter
import com.cookbook.app.cookbook.domain.ImportRecipeResponse
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeAuthorRequest
import com.cookbook.app.cookbook.domain.RecipeNote
import com.cookbook.app.cookbook.domain.UploadCoverImageResponse
import com.cookbook.app.network.CookBookHttpClientFactory
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.forms.formData
import io.ktor.client.request.forms.submitFormWithBinaryData
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.Headers
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import io.ktor.http.isSuccess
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

@Serializable
private data class PublishBody(val isPublic: Boolean)

@Serializable
private data class ImportUrlBody(
    val mode: String = "url",
    val url: String,
)

@Serializable
private data class ImportTextBody(
    val mode: String = "text",
    val text: String,
    val sourceUrl: String? = null,
)

@Serializable
private data class ApiErrorDetail(
    val code: String = "",
    val message: String = "",
)

@Serializable
private data class ApiErrorEnvelope(
    val error: ApiErrorDetail? = null,
)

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

    suspend fun createRecipe(request: RecipeAuthorRequest): Recipe {
        val response = client.post("api/cookbook") {
            contentType(ContentType.Application.Json)
            setBody(request)
        }
        return decodeOrThrow<RecipeEnvelope>(response).recipe
    }

    suspend fun updateRecipe(recipeId: String, request: RecipeAuthorRequest): Recipe {
        val response = client.patch("api/cookbook/$recipeId") {
            contentType(ContentType.Application.Json)
            setBody(request)
        }
        return decodeOrThrow<RecipeEnvelope>(response).recipe
    }

    suspend fun setPublished(recipeId: String, isPublic: Boolean): Recipe {
        val response = client.patch("api/cookbook/$recipeId") {
            contentType(ContentType.Application.Json)
            setBody(PublishBody(isPublic))
        }
        return decodeOrThrow<RecipeEnvelope>(response).recipe
    }

    suspend fun importRecipeFromUrl(url: String): ImportRecipeResponse {
        val response = client.post("api/cookbook/import") {
            contentType(ContentType.Application.Json)
            setBody(ImportUrlBody(url = url))
        }
        return decodeOrThrow(response)
    }

    suspend fun importRecipeFromText(text: String, sourceUrl: String? = null): ImportRecipeResponse {
        val response = client.post("api/cookbook/import") {
            contentType(ContentType.Application.Json)
            setBody(ImportTextBody(text = text, sourceUrl = sourceUrl))
        }
        return decodeOrThrow(response)
    }

    suspend fun uploadCoverImage(
        bytes: ByteArray,
        fileName: String,
        contentType: String,
    ): String {
        val response = client.submitFormWithBinaryData(
            url = "api/cookbook/image",
            formData = formData {
                append(
                    key = "file",
                    value = bytes,
                    headers = Headers.build {
                        append(HttpHeaders.ContentType, contentType)
                        append(HttpHeaders.ContentDisposition, "filename=\"$fileName\"")
                    },
                )
            },
        )
        return decodeOrThrow<UploadCoverImageResponse>(response).imageUrl
    }

    private suspend inline fun <reified T> decodeOrThrow(response: HttpResponse): T {
        if (response.status.isSuccess()) {
            return response.body()
        }
        val rawBody = runCatching { response.bodyAsText() }.getOrNull().orEmpty()
        val serverMessage = runCatching {
            CookBookHttpClientFactory.defaultJson
                .decodeFromString<ApiErrorEnvelope>(rawBody)
                .error
                ?.message
        }.getOrNull()?.takeIf { it.isNotBlank() }

        throw IllegalStateException(
            serverMessage ?: "Request failed (${response.status.value}).",
        )
    }
}
