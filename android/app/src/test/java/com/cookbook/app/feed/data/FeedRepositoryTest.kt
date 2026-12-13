package com.cookbook.app.feed.data

import com.cookbook.app.feed.domain.FeedSort
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FeedRepositoryTest {

    private class StaticTokenProvider(private val token: String?) : TokenProvider {
        override suspend fun currentAccessToken(): String? = token
        override suspend fun refreshAccessToken(): String? = null
    }

    @Test
    fun `queryFeed sends sort and pagination params and decodes FeedPageResult`() = runTest {
        var capturedPath: String? = null
        var capturedParams: Map<String, List<String>> = emptyMap()

        val engine = MockEngine { request ->
            capturedPath = request.url.encodedPath
            capturedParams = request.url.parameters.entries().associate { it.key to it.value }
            respond(
                content = """
                    {
                      "items": [
                        {
                          "recipe": {
                            "id": "pub-1",
                            "title": "Sourdough Focaccia",
                            "summary": "Crisp olive oil crumb.",
                            "servings": 6,
                            "ingredients": [],
                            "instructions": []
                          },
                          "creator": {
                            "username": "baker_sam",
                            "displayName": "Sam",
                            "avatarUrl": null
                          },
                          "likeCount": 14,
                          "likedByMe": true,
                          "commentCount": 3
                        }
                      ],
                      "totalCount": 1,
                      "page": 2,
                      "pageSize": 12,
                      "totalPages": 2,
                      "sort": "most_liked"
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
        val repo = HttpFeedRepository(client)

        val result = repo.queryFeed(sort = FeedSort.MostLiked, page = 2, pageSize = 12)

        assertTrue(result.isSuccess)
        assertEquals("/api/feed", capturedPath)
        assertEquals(listOf("most_liked"), capturedParams["sort"])
        assertEquals(listOf("2"), capturedParams["page"])
        val page = result.getOrThrow()
        assertEquals(1, page.items.size)
        assertEquals("Sourdough Focaccia", page.items.single().recipe.title)
        assertEquals("baker_sam", page.items.single().creator.username)
        assertTrue(page.items.single().likedByMe)
    }

    @Test
    fun `setRecipeLiked uses POST to like and DELETE to unlike`() = runTest {
        val methods = mutableListOf<HttpMethod>()
        val engine = MockEngine { request ->
            methods.add(request.method)
            val liked = request.method == HttpMethod.Post
            respond(
                content = """
                    {
                      "recipeId": "pub-1",
                      "likeCount": ${if (liked) 15 else 14},
                      "likedByMe": $liked,
                      "likedBy": []
                    }
                """.trimIndent(),
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider("jwt-token"),
            onSessionExpired = {},
        )
        val repo = HttpFeedRepository(client)

        val likedRes = repo.setRecipeLiked("pub-1", liked = true).getOrThrow()
        val unlikedRes = repo.setRecipeLiked("pub-1", liked = false).getOrThrow()

        assertEquals(listOf(HttpMethod.Post, HttpMethod.Delete), methods)
        assertTrue(likedRes.likedByMe)
        assertEquals(15, likedRes.likeCount)
        assertFalse(unlikedRes.likedByMe)
        assertEquals(14, unlikedRes.likeCount)
    }

    @Test
    fun `createComment and listComments decode comment envelopes`() = runTest {
        var postBody = ""
        val engine = MockEngine { request ->
            when (request.method) {
                HttpMethod.Post -> {
                    postBody = request.body.toByteArray().decodeToString()
                    respond(
                        content = """
                            {
                              "comment": {
                                "id": "c-1",
                                "recipeId": "pub-1",
                                "userId": "u-1",
                                "username": "chef_aria",
                                "displayName": "Aria",
                                "avatarUrl": null,
                                "body": "Turned out great!",
                                "createdAt": "2026-12-11T10:00:00Z",
                                "updatedAt": "2026-12-11T10:00:00Z"
                              }
                            }
                        """.trimIndent(),
                        status = HttpStatusCode.Created,
                        headers = headersOf(HttpHeaders.ContentType, "application/json"),
                    )
                }
                else -> respond(
                    content = """
                        {
                          "comments": [
                            {
                              "id": "c-1",
                              "recipeId": "pub-1",
                              "userId": "u-1",
                              "username": "chef_aria",
                              "displayName": "Aria",
                              "avatarUrl": null,
                              "body": "Turned out great!",
                              "createdAt": "2026-12-11T10:00:00Z",
                              "updatedAt": "2026-12-11T10:00:00Z"
                            }
                          ]
                        }
                    """.trimIndent(),
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider("jwt-token"),
            onSessionExpired = {},
        )
        val repo = HttpFeedRepository(client)

        val created = repo.createComment("pub-1", "Turned out great!").getOrThrow()
        val list = repo.listComments("pub-1").getOrThrow()

        assertTrue(postBody.contains("\"body\":\"Turned out great!\""))
        assertEquals("c-1", created.id)
        assertEquals(1, list.size)
        assertEquals("Turned out great!", list.single().body)
    }
}
