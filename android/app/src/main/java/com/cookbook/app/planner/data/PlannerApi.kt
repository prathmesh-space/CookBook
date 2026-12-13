package com.cookbook.app.planner.data

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.contentType

class PlannerApi(
    private val httpClient: HttpClient,
) {
    suspend fun listMeals(startDate: String, endDate: String): List<PlannedMeal> {
        val response = httpClient.get("api/planner") {
            parameter("startDate", startDate)
            parameter("endDate", endDate)
        }
        ensureSuccess(response, "Failed to load planned meals")
        return response.body<PlannerListResponse>().meals
    }

    suspend fun scheduleMeal(
        planDates: List<String>,
        mealSlot: String,
        recipeId: String,
        servingsMultiplier: Double,
    ): List<PlannedMeal> {
        val response = httpClient.post("api/planner") {
            contentType(ContentType.Application.Json)
            setBody(
                ScheduleMealRequest(
                    planDates = planDates,
                    mealSlot = mealSlot,
                    recipeId = recipeId,
                    servingsMultiplier = servingsMultiplier,
                ),
            )
        }
        ensureSuccess(response, "Failed to schedule meal")
        return response.body<PlannerListResponse>().meals
    }

    suspend fun updateMeal(
        mealId: String,
        planDate: String? = null,
        mealSlot: String? = null,
        servingsMultiplier: Double? = null,
    ): PlannedMeal {
        val response = httpClient.patch("api/planner/$mealId") {
            contentType(ContentType.Application.Json)
            setBody(
                UpdatePlannedMealRequest(
                    planDate = planDate,
                    mealSlot = mealSlot,
                    servingsMultiplier = servingsMultiplier,
                ),
            )
        }
        ensureSuccess(response, "Failed to update meal")
        return response.body<PlannerItemResponse>().meal
    }

    suspend fun removeMeal(mealId: String) {
        val response = httpClient.delete("api/planner/$mealId")
        ensureSuccess(response, "Failed to remove meal")
    }

    suspend fun listCookbookRecipes(): List<PlannedRecipeSummary> {
        val response = httpClient.get("api/cookbook") {
            parameter("pageSize", 100)
        }
        ensureSuccess(response, "Failed to load cookbook recipes")
        return response.body<CookbookRecipesListResponse>().recipes
    }

    private fun ensureSuccess(response: HttpResponse, fallbackMessage: String) {
        if (response.status.value !in 200..299) {
            throw IllegalStateException("$fallbackMessage (${response.status.value})")
        }
    }
}
