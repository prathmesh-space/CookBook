package com.cookbook.app.data.remote

import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeRepositoryTest {

    private class StaticTokenProvider(private val token: String?) : TokenProvider {
        override suspend fun currentAccessToken(): String? = token
        override suspend fun refreshAccessToken(): String? = null
    }

    @Test
    fun `loadHomeSnapshot fetches todays meals and catalog picks when signed in`() = runTest {
        val requestedPaths = java.util.Collections.synchronizedList(mutableListOf<String>())
        val engine = MockEngine { request ->
            requestedPaths.add(request.url.encodedPath)
            when (request.url.encodedPath) {
                "/api/planner" -> respond(
                    content = """
                        {
                          "meals": [
                            {
                              "id": "m1",
                              "planDate": "2026-12-11",
                              "mealSlot": "dinner",
                              "recipeId": "r1",
                              "servingsMultiplier": 1.0,
                              "recipe": {
                                "id": "r1",
                                "title": "Harvest Stew",
                                "summary": "Cozy root vegetable stew",
                                "servings": 4,
                                "ingredients": [],
                                "instructions": []
                              }
                            }
                          ]
                        }
                    """.trimIndent(),
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
                "/api/catalog" -> respond(
                    content = """
                        {
                          "mode": "search",
                          "items": [
                            {
                              "id": "r2",
                              "title": "Honey Oat Scones",
                              "summary": "Flaky morning scones",
                              "servings": 6,
                              "ingredients": [],
                              "instructions": []
                            }
                          ],
                          "totalCount": 1,
                          "page": 1,
                          "pageSize": 6,
                          "totalPages": 1,
                          "facets": {"diets": [], "intolerances": [], "cuisines": [], "mealSlots": []}
                        }
                    """.trimIndent(),
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
                else -> respond("{}", HttpStatusCode.NotFound)
            }
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider("jwt-123"),
            onSessionExpired = {},
        )
        val repo = HttpHomeRepository(client, HttpCatalogRepository(client))

        val result = repo.loadHomeSnapshot(localDate = "2026-12-11", isSignedIn = true)
        assertTrue(result.isSuccess)
        val snapshot = result.getOrThrow()
        assertEquals(1, snapshot.todayMeals.size)
        assertEquals(MealSlot.Dinner, snapshot.todayMeals.single().mealSlot)
        assertEquals("Harvest Stew", snapshot.todayMeals.single().recipe.title)
        assertEquals(1, snapshot.catalogPicks.size)
        assertEquals("Honey Oat Scones", snapshot.catalogPicks.single().title)
        assertTrue("/api/planner" in requestedPaths)
        assertTrue("/api/catalog" in requestedPaths)
    }

    @Test
    fun `loadHomeSnapshot skips planner request when guest`() = runTest {
        val requestedPaths = mutableListOf<String>()
        val engine = MockEngine { request ->
            requestedPaths.add(request.url.encodedPath)
            respond(
                content = """
                    {
                      "mode": "search",
                      "items": [],
                      "totalCount": 0,
                      "page": 1,
                      "pageSize": 6,
                      "totalPages": 0,
                      "facets": {"diets": [], "intolerances": [], "cuisines": [], "mealSlots": []}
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
        val repo = HttpHomeRepository(client, HttpCatalogRepository(client))

        val result = repo.loadHomeSnapshot(localDate = "2026-12-11", isSignedIn = false)
        assertTrue(result.isSuccess)
        assertTrue(result.getOrThrow().todayMeals.isEmpty())
        assertEquals(listOf("/api/catalog"), requestedPaths)
    }
}
