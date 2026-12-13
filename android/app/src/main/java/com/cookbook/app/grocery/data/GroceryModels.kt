package com.cookbook.app.grocery.data

import kotlinx.serialization.Serializable

@Serializable
data class GroceryItem(
    val id: String,
    val userId: String,
    val name: String,
    val amount: Double? = null,
    val unit: String = "",
    val checked: Boolean = false,
    val sourceRecipeId: String? = null,
    val sourceDateRange: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
)

data class GroceryCheckoffOutboxEntry(
    val itemId: String,
    val checked: Boolean,
    val updatedAtEpochMs: Long,
)

@Serializable
data class GroceryListBatchResult(
    val items: List<GroceryItem> = emptyList(),
    val addedCount: Int = 0,
    val updatedCount: Int = 0,
    val mealCount: Int? = null,
)

data class OutboxSyncResult(
    val syncedCount: Int,
    val dropped404Count: Int,
    val retryCount: Int,
)

@Serializable
data class GroceryListResponse(
    val items: List<GroceryItem> = emptyList(),
)

@Serializable
data class GroceryItemResponse(
    val item: GroceryItem,
)

@Serializable
data class ToggleGroceryItemRequest(
    val checked: Boolean,
)

@Serializable
data class AddManualGroceryItemRequest(
    val mode: String = "manual",
    val name: String,
    val amount: Double? = null,
    val unit: String = "",
)

@Serializable
data class ImportMealPlanGroceryRequest(
    val mode: String = "meal_plan",
    val startDate: String,
    val endDate: String,
)

@Serializable
data class ClearCheckedResponse(
    val deletedCount: Int = 0,
)
