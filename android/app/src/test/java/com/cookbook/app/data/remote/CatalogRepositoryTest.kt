package com.cookbook.app.data.remote

import com.cookbook.app.domain.model.CatalogQuery
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CatalogRepositoryTest {

    private class StaticTokenProvider(private val token: String?) : TokenProvider {
        override suspend fun currentAccessToken(): String? = token
        override suspend fun refreshAccessToken(): String? = null
    }

    @Test
    fun `queryCatalog sends search filters and pagination params`() = runTest {
        var capturedPath: String? = null
        var capturedParams: Map<String, List<String>> = emptyMap()

        val engine = MockEngine { request ->
            capturedPath = request.url.encodedPath
            capturedParams = request.url.parameters.entries().associate { it.key to it.value }
            respond(
                content = """
                    {
                      "mode": "search",
                      "items": [
                        {
                          "id": "r1",
                          "title": "Roasted Garlic Pasta",
                          "summary": "Simple weeknight pasta",
                          "cuisines": ["Italian"],
                          "mealSlots": ["dinner"],
                          "dietTags": ["vegetarian"],
                          "servings": 4,
                          "ingredients": [],
                          "instructions": []
                        }
                      ],
                      "totalCount": 1,
                      "page": 2,
                      "pageSize": 6,
                      "totalPages": 2,
                      "facets": {
                        "diets": ["vegetarian"],
                        "intolerances": [],
                        "cuisines": ["Italian"],
                        "mealSlots": ["breakfast", "lunch", "dinner", "snack"]
                      }
                    }
                """.trimIndent(),
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider(null),
            onSessionExpired = {},
        )
        val repo = HttpCatalogRepository(client)

        val result = repo.queryCatalog(
            CatalogQuery(
                query = "pasta",
                diets = listOf("vegetarian"),
                cuisines = listOf("Italian"),
                mealSlots = listOf(MealSlot.Dinner),
                page = 2,
                pageSize = 6,
            ),
        )

        assertTrue(result.isSuccess)
        assertEquals("/api/catalog", capturedPath)
        assertEquals(listOf("pasta"), capturedParams["q"])
        assertEquals(listOf("vegetarian"), capturedParams["diet"])
        assertEquals(listOf("Italian"), capturedParams["cuisine"])
        assertEquals(listOf("dinner"), capturedParams["slot"])
        assertEquals(listOf("2"), capturedParams["page"])
        assertEquals("Roasted Garlic Pasta", result.getOrThrow().items.single().title)
    }

    @Test
    fun `getCatalogRecipe fetches recipe detail by id`() = runTest {
        var capturedPath: String? = null
        val engine = MockEngine { request ->
            capturedPath = request.url.encodedPath
            respond(
                content = """
                    {
                      "recipe": {
                        "id": "r-42",
                        "title": "Berry Oats",
                        "summary": "Warm breakfast bowl",
                        "cuisines": ["American"],
                        "mealSlots": ["breakfast"],
                        "dietTags": ["vegan"],
                        "servings": 2,
                        "ingredients": [{"name": "Oats", "amount": 1.0, "unit": "cup"}],
                        "instructions": [{"stepNumber": 1, "text": "Simmer 5 minutes."}]
                      }
                    }
                """.trimIndent(),
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider(null),
            onSessionExpired = {},
        )
        val repo = HttpCatalogRepository(client)

        val result = repo.getCatalogRecipe("r-42")
        assertTrue(result.isSuccess)
        assertEquals("/api/catalog/r-42", capturedPath)
        assertEquals("Berry Oats", result.getOrThrow().title)
        assertEquals(1, result.getOrThrow().ingredients.size)
    }

    @Test
    fun `saveToCookbook posts sourceRecipeId and returns saved snapshot copy`() = runTest {
        var capturedMethod: HttpMethod? = null
        var capturedPath: String? = null

        val engine = MockEngine { request ->
            capturedMethod = request.method
            capturedPath = request.url.encodedPath
            respond(
                content = """
                    {
                      "recipe": {
                        "id": "copy-99",
                        "source": "saved_copy",
                        "sourceRecipeId": "r-42",
                        "title": "Berry Oats",
                        "summary": "Warm breakfast bowl",
                        "servings": 2,
                        "ingredients": [],
                        "instructions": []
                      }
                    }
                """.trimIndent(),
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider("jwt-123"),
            onSessionExpired = {},
        )
        val repo = HttpCatalogRepository(client)

        val result = repo.saveToCookbook("r-42")
        assertTrue(result.isSuccess)
        assertEquals(HttpMethod.Post, capturedMethod)
        assertEquals("/api/cookbook", capturedPath)
        assertEquals("copy-99", result.getOrThrow().id)
        assertEquals("saved_copy", result.getOrThrow().source)
        assertEquals("r-42", result.getOrThrow().sourceRecipeId)
    }

    @Test
    fun `getCatalogRecipe returns failure on 404`() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"error":"Recipe not found"}""",
                status = HttpStatusCode.NotFound,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider(null),
            onSessionExpired = {},
        )
        val repo = HttpCatalogRepository(client)

        val result = repo.getCatalogRecipe("missing")
        assertTrue(result.isFailure)
    }
}
