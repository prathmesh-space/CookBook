package com.cookbook.app.network

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.get
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CookBookHttpClientFactoryTest {

    @Test
    fun attachesBearerHeaderWhenAccessTokenIsPresent() = runTest {
        var capturedAuthHeader: String? = null
        val engine = MockEngine { request ->
            capturedAuthHeader = request.headers[HttpHeaders.Authorization]
            respond(
                content = """{"ok":true}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val tokenProvider = FakeTokenProvider(accessToken = "jwt-abc-123")
        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = tokenProvider,
            onSessionExpired = {},
        )

        val response = client.get("/api/profile")

        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals("Bearer jwt-abc-123", capturedAuthHeader)
    }

    @Test
    fun omitsAuthorizationHeaderWhenAccessTokenIsNull() = runTest {
        var capturedAuthHeader: String? = "unexpected"
        val engine = MockEngine { request ->
            capturedAuthHeader = request.headers[HttpHeaders.Authorization]
            respond(
                content = """{"recipes":[]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val tokenProvider = FakeTokenProvider(accessToken = null)
        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = tokenProvider,
            onSessionExpired = {},
        )

        val response = client.get("/api/catalog")

        assertEquals(HttpStatusCode.OK, response.status)
        assertNull(capturedAuthHeader)
    }

    @Test
    fun refreshesExpiredTokenAndRetriesOnceOnUnauthorized() = runTest {
        val seenAuthHeaders = mutableListOf<String?>()
        val engine = MockEngine { request ->
            val auth = request.headers[HttpHeaders.Authorization]
            seenAuthHeaders.add(auth)
            if (auth == "Bearer expired-token") {
                respond(
                    content = """{"error":"unauthorized"}""",
                    status = HttpStatusCode.Unauthorized,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            } else {
                respond(
                    content = """{"profile":{"id":"u1"}}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        val tokenProvider = FakeTokenProvider(
            accessToken = "expired-token",
            refreshedToken = "fresh-token",
        )
        var sessionExpiredCalled = false
        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = tokenProvider,
            onSessionExpired = { sessionExpiredCalled = true },
        )

        val response = client.get("/api/profile")

        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(listOf("Bearer expired-token", "Bearer fresh-token"), seenAuthHeaders)
        assertEquals(1, tokenProvider.refreshCount)
        assertEquals(false, sessionExpiredCalled)
    }

    @Test
    fun notifiesSessionExpiredWhenRefreshFailsAfterUnauthorized() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"error":"unauthorized"}""",
                status = HttpStatusCode.Unauthorized,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val tokenProvider = FakeTokenProvider(
            accessToken = "expired-token",
            refreshedToken = null,
        )
        var sessionExpiredCalled = false
        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = tokenProvider,
            onSessionExpired = { sessionExpiredCalled = true },
        )

        val response = client.get("/api/profile")

        assertEquals(HttpStatusCode.Unauthorized, response.status)
        assertEquals(1, tokenProvider.refreshCount)
        assertTrue(sessionExpiredCalled)
    }

    private class FakeTokenProvider(
        private var accessToken: String?,
        private val refreshedToken: String? = null,
    ) : TokenProvider {
        var refreshCount: Int = 0
            private set

        override suspend fun currentAccessToken(): String? = accessToken

        override suspend fun refreshAccessToken(): String? {
            refreshCount++
            if (refreshedToken != null) {
                accessToken = refreshedToken
            }
            return refreshedToken
        }
    }
}
