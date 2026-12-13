package com.cookbook.app.data.remote

import com.cookbook.app.domain.model.CatalogQuery
import com.cookbook.app.domain.model.PlannedMeal
import com.cookbook.app.domain.model.PlannerMealsResponse
import com.cookbook.app.domain.model.Recipe
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.http.isSuccess
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

data class HomeSnapshot(
    val todayMeals: List<PlannedMeal>,
    val catalogPicks: List<Recipe>,
)

interface HomeRepository {
    suspend fun loadHomeSnapshot(localDate: String, isSignedIn: Boolean): Result<HomeSnapshot>
}

class HttpHomeRepository(
    private val httpClient: HttpClient,
    private val catalogRepository: CatalogRepository,
) : HomeRepository {

    override suspend fun loadHomeSnapshot(
        localDate: String,
        isSignedIn: Boolean,
    ): Result<HomeSnapshot> = runCatching {
        coroutineScope {
            val mealsDeferred = if (isSignedIn) {
                async {
                    val response = httpClient.get("/api/planner") {
                        parameter("startDate", localDate)
                        parameter("endDate", localDate)
                    }
                    if (!response.status.isSuccess()) {
                        error("Failed to load today's meals (${response.status.value})")
                    }
                    response.body<PlannerMealsResponse>().meals
                }
            } else {
                null
            }

            val catalogDeferred = async {
                catalogRepository.queryCatalog(
                    CatalogQuery(
                        page = 1,
                        pageSize = 6,
                        mode = "search",
                    ),
                ).getOrThrow().items
            }

            HomeSnapshot(
                todayMeals = mealsDeferred?.await() ?: emptyList(),
                catalogPicks = catalogDeferred.await(),
            )
        }
    }
}
