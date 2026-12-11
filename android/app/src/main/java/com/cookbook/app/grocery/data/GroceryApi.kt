package com.cookbook.app.grocery.data

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType

sealed interface PatchGroceryResult {
    data class Success(val item: GroceryItem) : PatchGroceryResult
    data object NotFound : PatchGroceryResult
    data class Failure(val statusCode: Int, val message: String) : PatchGroceryResult
}

class GroceryApi(
    private val httpClient: HttpClient,
) {
    suspend fun listItems(): List<GroceryItem> {
        val response = httpClient.get("api/grocery-list")
        ensureSuccess(response, "Failed to load grocery list")
        return response.body<GroceryListResponse>().items
    }

    suspend fun addManualItem(
        name: String,
        amount: Double?,
        unit: String,
    ): GroceryListBatchResult {
        val response = httpClient.post("api/grocery-list") {
            contentType(ContentType.Application.Json)
            setBody(
                AddManualGroceryItemRequest(
                    name = name,
                    amount = amount,
                    unit = unit,
                ),
            )
        }
        ensureSuccess(response, "Failed to add grocery item")
        return response.body()
    }

    suspend fun importFromMealPlan(
        startDate: String,
        endDate: String,
    ): GroceryListBatchResult {
        val response = httpClient.post("api/grocery-list") {
            contentType(ContentType.Application.Json)
            setBody(
                ImportMealPlanGroceryRequest(
                    startDate = startDate,
                    endDate = endDate,
                ),
            )
        }
        ensureSuccess(response, "Failed to import meal ingredients")
        return response.body()
    }

    suspend fun setItemChecked(itemId: String, checked: Boolean): PatchGroceryResult {
        val response = httpClient.patch("api/grocery-list/$itemId") {
            contentType(ContentType.Application.Json)
            setBody(ToggleGroceryItemRequest(checked = checked))
        }
        return when (response.status) {
            HttpStatusCode.NotFound -> PatchGroceryResult.NotFound
            in HttpStatusCode.OK..HttpStatusCode.NoContent -> {
                PatchGroceryResult.Success(response.body<GroceryItemResponse>().item)
            }
            else -> PatchGroceryResult.Failure(
                statusCode = response.status.value,
                message = "HTTP ${response.status.value}",
            )
        }
    }

    suspend fun deleteItem(itemId: String) {
        val response = httpClient.delete("api/grocery-list/$itemId")
        if (response.status != HttpStatusCode.NotFound) {
            ensureSuccess(response, "Failed to delete grocery item")
        }
    }

    suspend fun clearChecked(): Int {
        val response = httpClient.delete("api/grocery-list")
        ensureSuccess(response, "Failed to clear checked items")
        return response.body<ClearCheckedResponse>().deletedCount
    }

    private fun ensureSuccess(response: HttpResponse, fallbackMessage: String) {
        if (response.status.value !in 200..299) {
            throw IllegalStateException("$fallbackMessage (${response.status.value})")
        }
    }
}
