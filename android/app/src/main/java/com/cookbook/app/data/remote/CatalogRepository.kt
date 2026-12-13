package com.cookbook.app.data.remote

import com.cookbook.app.domain.model.CatalogPageResult
import com.cookbook.app.domain.model.CatalogQuery
import com.cookbook.app.domain.model.CatalogRecipeResponse
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.domain.model.SaveToCookbookRequest
import com.cookbook.app.domain.model.SaveToCookbookResponse
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess

interface CatalogRepository {
    suspend fun queryCatalog(query: CatalogQuery): Result<CatalogPageResult>
    suspend fun getCatalogRecipe(recipeId: String): Result<Recipe>
    suspend fun saveToCookbook(sourceRecipeId: String): Result<Recipe>
}

class HttpCatalogRepository(
    private val httpClient: HttpClient,
) : CatalogRepository {

    override suspend fun queryCatalog(query: CatalogQuery): Result<CatalogPageResult> =
        runCatching {
            val response = httpClient.get("/api/catalog") {
                if (query.query.isNotBlank()) {
                    parameter("q", query.query.trim())
                }
                query.diets.forEach { parameter("diet", it) }
                query.intolerances.forEach { parameter("exclude", it) }
                query.cuisines.forEach { parameter("cuisine", it) }
                query.mealSlots.forEach { parameter("slot", it.apiValue) }
                if (query.page > 1) {
                    parameter("page", query.page)
                }
                parameter("pageSize", query.pageSize)
                if (!query.mode.isNullOrBlank()) {
                    parameter("mode", query.mode)
                }
            }
            if (!response.status.isSuccess()) {
                error("Catalog request failed (${response.status.value})")
            }
            response.body<CatalogPageResult>()
        }

    override suspend fun getCatalogRecipe(recipeId: String): Result<Recipe> =
        runCatching {
            val response = httpClient.get("/api/catalog/$recipeId")
            if (!response.status.isSuccess()) {
                error("Recipe not found or unavailable (${response.status.value})")
            }
            response.body<CatalogRecipeResponse>().recipe
        }

    override suspend fun saveToCookbook(sourceRecipeId: String): Result<Recipe> =
        runCatching {
            val response = httpClient.post("/api/cookbook") {
                contentType(ContentType.Application.Json)
                setBody(SaveToCookbookRequest(sourceRecipeId = sourceRecipeId))
            }
            if (!response.status.isSuccess()) {
                error("Could not save recipe to Cookbook (${response.status.value})")
            }
            response.body<SaveToCookbookResponse>().recipe
        }
}
