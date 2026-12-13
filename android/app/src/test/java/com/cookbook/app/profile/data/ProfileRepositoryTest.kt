package com.cookbook.app.profile.data

import com.cookbook.app.cookbook.media.CompressedCoverImage
import com.cookbook.app.cookbook.media.CoverImageProcessor
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import com.cookbook.app.profile.domain.ProfileUpdateRequest
import com.cookbook.app.profile.domain.SocialLinks
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProfileRepositoryTest {

    private class StaticTokenProvider(private val token: String?) : TokenProvider {
        override suspend fun currentAccessToken(): String? = token
        override suspend fun refreshAccessToken(): String? = null
    }

    private class FakeCoverImageProcessor : CoverImageProcessor {
        var calledWithUri: String? = null
        override suspend fun processUri(uriString: String): Result<CompressedCoverImage> {
            calledWithUri = uriString
            return Result.success(
                CompressedCoverImage(
                    bytes = byteArrayOf(1, 2, 3, 4),
                    fileName = "avatar.jpg",
                    contentType = "image/jpeg",
                    width = 512,
                    height = 512,
                ),
            )
        }
    }

    @Test
    fun `getPublicProfileByUsername fetches api u username and decodes top and authored recipes`() = runTest {
        var capturedPath: String? = null
        val engine = MockEngine { request ->
            capturedPath = request.url.encodedPath
            respond(
                content = """
                    {
                      "profile": {
                        "id": "u-1",
                        "username": "chef_aria",
                        "displayName": "Aria Chen",
                        "avatarUrl": "https://cdn.example.com/aria.jpg",
                        "bio": "Sourdough & seasonal bowls.",
                        "socialLinks": {
                          "website": "https://ariacooks.com",
                          "instagram": "@chef_aria"
                        },
                        "stats": {
                          "publishedRecipesCount": 4,
                          "likesReceivedCount": 42
                        },
                        "topRecipes": [
                          { "id": "r-top-1", "title": "Miso Ramen", "servings": 2 }
                        ],
                        "publishedRecipes": [
                          { "id": "r-top-1", "title": "Miso Ramen", "servings": 2 },
                          { "id": "r-2", "title": "Yuzu Tart", "servings": 6 }
                        ]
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
        val repo = HttpProfileRepository(client, FakeCoverImageProcessor())

        val result = repo.getPublicProfileByUsername("chef_aria")

        assertTrue(result.isSuccess)
        assertEquals("/api/u/chef_aria", capturedPath)
        val profile = result.getOrThrow()
        assertEquals("Aria Chen", profile.displayName)
        assertEquals(42, profile.stats.likesReceivedCount)
        assertEquals(1, profile.topRecipes.size)
        assertEquals(2, profile.publishedRecipes.size)
        assertEquals("https://ariacooks.com", profile.socialLinks.website)
    }

    @Test
    fun `updateProfile and setTopRecipePinned send expected payloads`() = runTest {
        val requests = mutableListOf<Pair<HttpMethod, String>>()
        val engine = MockEngine { request ->
            requests.add(request.method to request.url.encodedPath)
            respond(
                content = """
                    {
                      "profile": {
                        "id": "u-1",
                        "email": "aria@example.com",
                        "displayName": "Aria Updated",
                        "username": "chef_aria",
                        "bio": "Updated bio",
                        "socialLinks": { "instagram": "@chef_aria" },
                        "topRecipeIds": ["r-1"],
                        "avatarUrl": null,
                        "dietaryPreferences": ["vegetarian"]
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
            tokenProvider = StaticTokenProvider("jwt-token"),
            onSessionExpired = {},
        )
        val repo = HttpProfileRepository(client, FakeCoverImageProcessor())

        val updated = repo.updateProfile(
            ProfileUpdateRequest(
                displayName = "Aria Updated",
                bio = "Updated bio",
                socialLinks = SocialLinks(instagram = "@chef_aria"),
            ),
        ).getOrThrow()
        val pinned = repo.setTopRecipePinned("r-1", pinned = true).getOrThrow()
        repo.setTopRecipePinned("r-1", pinned = false).getOrThrow()

        assertEquals(
            listOf(
                HttpMethod.Patch to "/api/profile",
                HttpMethod.Post to "/api/profile/top-recipes",
                HttpMethod.Delete to "/api/profile/top-recipes",
            ),
            requests,
        )
        assertEquals("Aria Updated", updated.displayName)
        assertEquals(listOf("r-1"), pinned.topRecipeIds)
    }

    @Test
    fun `uploadCompressedAvatar compresses image, uploads multipart, and patches profile avatarUrl`() = runTest {
        val processor = FakeCoverImageProcessor()
        val paths = mutableListOf<String>()
        var patchedBody = ""

        val engine = MockEngine { request ->
            paths.add(request.url.encodedPath)
            when (request.url.encodedPath) {
                "/api/profile/avatar" -> respond(
                    content = """{ "avatarUrl": "https://cdn.example.com/new-avatar.jpg" }""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
                else -> {
                    patchedBody = request.body.toByteArray().decodeToString()
                    respond(
                        content = """
                            {
                              "profile": {
                                "id": "u-1",
                                "email": "aria@example.com",
                                "displayName": "Aria",
                                "username": "chef_aria",
                                "avatarUrl": "https://cdn.example.com/new-avatar.jpg",
                                "dietaryPreferences": []
                              }
                            }
                        """.trimIndent(),
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, "application/json"),
                    )
                }
            }
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider("jwt-token"),
            onSessionExpired = {},
        )
        val repo = HttpProfileRepository(client, processor)

        val result = repo.uploadCompressedAvatar("content://media/avatar.png").getOrThrow()

        assertEquals("content://media/avatar.png", processor.calledWithUri)
        assertEquals(listOf("/api/profile/avatar", "/api/profile"), paths)
        assertTrue(patchedBody.contains("https://cdn.example.com/new-avatar.jpg"))
        assertEquals("https://cdn.example.com/new-avatar.jpg", result.avatarUrl)
    }
}
