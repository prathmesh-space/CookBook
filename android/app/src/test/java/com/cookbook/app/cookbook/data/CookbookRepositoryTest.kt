package com.cookbook.app.cookbook.data

import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.CookbookCounts
import com.cookbook.app.cookbook.domain.CookbookResult
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeIngredient
import com.cookbook.app.cookbook.domain.RecipeInstruction
import com.cookbook.app.cookbook.domain.RecipeNote
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.encodeToString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

class CookbookRepositoryTest {

    private val json = CookBookHttpClientFactory.defaultJson

    private val tokenProvider = object : TokenProvider {
        override suspend fun currentAccessToken(): String = "token"
        override suspend fun refreshAccessToken(): String? = null
    }

    private fun sampleRecipe(id: String = "r-1", title: String = "Miso Soup") = Recipe(
        id = id,
        ownerId = "u-1",
        source = "custom",
        title = title,
        summary = "Warm umami broth",
        servings = 2,
        ingredients = listOf(RecipeIngredient("White miso", 2.0, "tbsp")),
        instructions = listOf(RecipeInstruction(1, "Simmer dashi for 5 minutes.")),
    )

    private fun sampleNote(recipeId: String = "r-1", text: String = "Use red miso next time") = RecipeNote(
        userId = "u-1",
        recipeId = recipeId,
        note = text,
        createdAt = "2026-12-01T10:00:00Z",
        updatedAt = "2026-12-01T10:00:00Z",
    )

    private fun sampleCookLog(id: String = "log-1", recipeId: String = "r-1", note: String = "Great dinner") = CookLog(
        id = id,
        userId = "u-1",
        recipeId = recipeId,
        cookedAt = "2026-12-01T18:00:00Z",
        note = note,
        createdAt = "2026-12-01T18:00:00Z",
        updatedAt = "2026-12-01T18:00:00Z",
    )

    @Test
    fun `syncs cookbook recipes into local cache and keeps them readable when offline`() = runTest {
        var online = true
        val engine = MockEngine { request ->
            if (!online) throw IOException("Network unreachable")
            when (request.url.encodedPath) {
                "/api/cookbook" -> respond(
                    content = json.encodeToString(
                        CookbookResult(
                            items = listOf(sampleRecipe()),
                            counts = CookbookCounts(all = 1, custom = 1),
                        ),
                    ),
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                )
                else -> respondError(HttpStatusCode.NotFound)
            }
        }
        val localStore = InMemoryCookbookLocalStore()
        val repo = CookbookRepository(
            api = CookbookApiClient(
                CookBookHttpClientFactory.create(engine, "https://cookbook.test", tokenProvider, {}),
            ),
            localStore = localStore,
        )

        val syncResult = repo.refreshCookbook()
        assertTrue(syncResult.isSuccess)
        assertEquals(listOf("Miso Soup"), repo.observeRecipes().first().map { it.title })

        // Now go offline: refresh fails gracefully, cached recipe remains readable.
        online = false
        val offlineResult = repo.refreshCookbook()
        assertTrue(offlineResult.isFailure)
        assertEquals(listOf("Miso Soup"), repo.observeRecipes().first().map { it.title })
    }

    @Test
    fun `updates private note and cook logs online and caches them locally`() = runTest {
        val recipe = sampleRecipe()
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val jsonHeaders = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
            when {
                path == "/api/cookbook/r-1" && request.method == HttpMethod.Get -> respond(
                    content = """{"recipe":${json.encodeToString(recipe)}}""",
                    status = HttpStatusCode.OK,
                    headers = jsonHeaders,
                )
                path == "/api/recipes/r-1/notes" && request.method == HttpMethod.Get -> respond(
                    content = """{"note":null}""",
                    status = HttpStatusCode.OK,
                    headers = jsonHeaders,
                )
                path == "/api/recipes/r-1/notes" && request.method == HttpMethod.Put -> respond(
                    content = """{"note":${json.encodeToString(sampleNote())}}""",
                    status = HttpStatusCode.OK,
                    headers = jsonHeaders,
                )
                path == "/api/recipes/r-1/notes" && request.method == HttpMethod.Delete -> respond(
                    content = """{"deleted":true}""",
                    status = HttpStatusCode.OK,
                    headers = jsonHeaders,
                )
                path == "/api/recipes/r-1/cook-logs" && request.method == HttpMethod.Get -> respond(
                    content = """{"logs":[],"totalCount":0}""",
                    status = HttpStatusCode.OK,
                    headers = jsonHeaders,
                )
                path == "/api/recipes/r-1/cook-logs" && request.method == HttpMethod.Post -> respond(
                    content = """{"log":${json.encodeToString(sampleCookLog())}}""",
                    status = HttpStatusCode.Created,
                    headers = jsonHeaders,
                )
                path == "/api/recipes/r-1/cook-logs/log-1" && request.method == HttpMethod.Delete -> respond(
                    content = """{"deletedId":"log-1"}""",
                    status = HttpStatusCode.OK,
                    headers = jsonHeaders,
                )
                else -> respondError(HttpStatusCode.NotFound)
            }
        }
        val localStore = InMemoryCookbookLocalStore()
        val repo = CookbookRepository(
            api = CookbookApiClient(
                CookBookHttpClientFactory.create(engine, "https://cookbook.test", tokenProvider, {}),
            ),
            localStore = localStore,
        )

        repo.refreshRecipeDetail("r-1")
        assertNull(repo.observeNote("r-1").first())

        repo.savePrivateNote("r-1", "Use red miso next time").getOrThrow()
        assertEquals("Use red miso next time", repo.observeNote("r-1").first()?.note)

        repo.addCookLog("r-1", "Great dinner").getOrThrow()
        assertEquals(1, repo.observeCookLogs("r-1").first().size)

        repo.deleteCookLog("r-1", "log-1").getOrThrow()
        assertTrue(repo.observeCookLogs("r-1").first().isEmpty())

        repo.deletePrivateNote("r-1").getOrThrow()
        assertNull(repo.observeNote("r-1").first())
    }
}

private class InMemoryCookbookLocalStore : CookbookLocalStore {
    private val recipes = MutableStateFlow<Map<String, Recipe>>(emptyMap())
    private val notes = MutableStateFlow<Map<String, RecipeNote>>(emptyMap())
    private val cookLogs = MutableStateFlow<Map<String, List<CookLog>>>(emptyMap())

    override fun observeRecipes(): Flow<List<Recipe>> = recipes.map { it.values.toList() }

    override fun observeRecipe(recipeId: String): Flow<Recipe?> = recipes.map { it[recipeId] }

    override fun observeNote(recipeId: String): Flow<RecipeNote?> = notes.map { it[recipeId] }

    override fun observeCookLogs(recipeId: String): Flow<List<CookLog>> =
        cookLogs.map { it[recipeId].orEmpty() }

    override suspend fun replaceAllRecipes(items: List<Recipe>) {
        recipes.value = items.associateBy { it.id }
    }

    override suspend fun upsertRecipe(recipe: Recipe) {
        recipes.value = recipes.value + (recipe.id to recipe)
    }

    override suspend fun upsertNote(note: RecipeNote) {
        notes.value = notes.value + (note.recipeId to note)
    }

    override suspend fun deleteNote(recipeId: String) {
        notes.value = notes.value - recipeId
    }

    override suspend fun replaceCookLogs(recipeId: String, logs: List<CookLog>) {
        cookLogs.value = cookLogs.value + (recipeId to logs)
    }

    override suspend fun upsertCookLog(log: CookLog) {
        val current = cookLogs.value[log.recipeId].orEmpty().filterNot { it.id == log.id }
        cookLogs.value = cookLogs.value + (log.recipeId to (listOf(log) + current))
    }

    override suspend fun deleteCookLog(recipeId: String, logId: String) {
        val current = cookLogs.value[recipeId].orEmpty().filterNot { it.id == logId }
        cookLogs.value = cookLogs.value + (recipeId to current)
    }
}
