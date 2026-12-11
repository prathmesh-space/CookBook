package com.cookbook.app.health.data

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.contentType

class HealthApi(
    private val httpClient: HttpClient,
) {
    suspend fun getGoal(): NutritionGoal? {
        val response = httpClient.get("api/nutrition-goals")
        ensureSuccess(response, "Failed to load nutrition goal")
        return response.body<NutritionGoalResponse>().goal
    }

    suspend fun upsertGoal(request: UpsertNutritionGoalRequest): NutritionGoal {
        val response = httpClient.put("api/nutrition-goals") {
            contentType(ContentType.Application.Json)
            setBody(request)
        }
        ensureSuccess(response, "Failed to save nutrition goal")
        return response.body<NutritionGoalResponse>().goal
            ?: throw IllegalStateException("Server returned empty nutrition goal")
    }

    private fun ensureSuccess(response: HttpResponse, fallbackMessage: String) {
        if (response.status.value !in 200..299) {
            throw IllegalStateException("$fallbackMessage (${response.status.value})")
        }
    }
}
