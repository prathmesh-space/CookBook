package com.cookbook.app.network

import io.ktor.client.HttpClient
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.DefaultRequest
import io.ktor.client.plugins.HttpSend
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.plugin
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json

object CookBookHttpClientFactory {

    val defaultJson: Json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
    }

    fun create(
        engine: HttpClientEngine,
        baseUrl: String,
        tokenProvider: TokenProvider,
        onSessionExpired: suspend () -> Unit,
    ): HttpClient {
        val normalizedBaseUrl = baseUrl.trimEnd('/') + "/"
        val client = HttpClient(engine) {
            install(ContentNegotiation) {
                json(defaultJson)
            }
            install(DefaultRequest) {
                url(normalizedBaseUrl)
            }
        }

        client.plugin(HttpSend).intercept { request ->
            attachBearer(request, tokenProvider.currentAccessToken())
            val originalCall = execute(request)
            if (originalCall.response.status != HttpStatusCode.Unauthorized) {
                return@intercept originalCall
            }

            val refreshedToken = tokenProvider.refreshAccessToken()
            if (refreshedToken.isNullOrBlank()) {
                onSessionExpired()
                return@intercept originalCall
            }

            attachBearer(request, refreshedToken)
            val retryCall = execute(request)
            if (retryCall.response.status == HttpStatusCode.Unauthorized) {
                onSessionExpired()
            }
            retryCall
        }

        return client
    }

    private fun attachBearer(request: HttpRequestBuilder, token: String?) {
        request.headers.remove(HttpHeaders.Authorization)
        if (!token.isNullOrBlank()) {
            request.headers.append(HttpHeaders.Authorization, "Bearer $token")
        }
    }
}
