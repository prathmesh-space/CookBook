package com.cookbook.app.aichef.data

import com.cookbook.app.aichef.domain.AiChefRecipeDraft
import com.cookbook.app.aichef.domain.AiChefRecommendResponse
import com.cookbook.app.aichef.domain.AiChefRequest
import com.cookbook.app.domain.model.NutritionPerServing
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.domain.model.RecipeIngredient
import com.cookbook.app.domain.model.SaveToCookbookResponse
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import kotlinx.serialization.Serializable

interface AiChefRepository {
    suspend fun generateRecipe(request: AiChefRequest): Result<AiChefRecommendResponse>
    suspend fun saveToCookbook(draft: AiChefRecipeDraft): Result<Recipe>
}

@Serializable
private data class SaveAiInstructionBody(
    val text: String,
)

@Serializable
private data class SaveAiRecipeBody(
    val title: String,
    val summary: String,
    val cuisines: List<String>,
    val mealSlots: List<String>,
    val dietTags: List<String>,
    val intolerances: List<String>,
    val servings: Int,
    val prepMinutes: Int? = null,
    val cookMinutes: Int? = null,
    val imageUrl: String? = null,
    val source: String = "ai",
    val ingredients: List<RecipeIngredient>,
    val instructions: List<SaveAiInstructionBody>,
    val nutritionPerServing: NutritionPerServing? = null,
)

class HttpAiChefRepository(
    private val httpClient: HttpClient,
) : AiChefRepository {

    override suspend fun generateRecipe(request: AiChefRequest): Result<AiChefRecommendResponse> =
        runCatching {
            val response = httpClient.post("api/ai/recommend") {
                contentType(ContentType.Application.Json)
                setBody(request)
            }
            if (!response.status.isSuccess()) {
                error("AI Chef could not generate a recipe (${response.status.value}).")
            }
            response.body<AiChefRecommendResponse>()
        }

    override suspend fun saveToCookbook(draft: AiChefRecipeDraft): Result<Recipe> =
        runCatching {
            val response = httpClient.post("api/cookbook") {
                contentType(ContentType.Application.Json)
                setBody(
                    SaveAiRecipeBody(
                        title = draft.title,
                        summary = draft.summary,
                        cuisines = draft.cuisines,
                        mealSlots = draft.mealSlots.map { it.apiValue },
                        dietTags = draft.dietTags,
                        intolerances = draft.intolerances,
                        servings = draft.servings,
                        prepMinutes = draft.prepMinutes,
                        cookMinutes = draft.cookMinutes,
                        imageUrl = draft.imageUrl?.takeIf {
                            it.startsWith("https://") || it.startsWith("http://") || it.startsWith("/")
                        },
                        ingredients = draft.ingredients,
                        instructions = draft.instructions.map { SaveAiInstructionBody(it.text) },
                        nutritionPerServing = draft.nutritionPerServing,
                    ),
                )
            }
            if (!response.status.isSuccess()) {
                error("Could not save AI Chef recipe to Cookbook (${response.status.value}).")
            }
            response.body<SaveToCookbookResponse>().recipe
        }
}
