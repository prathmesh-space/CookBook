package com.cookbook.app.aichef.data

import com.cookbook.app.aichef.domain.AiChefMacroTargets
import com.cookbook.app.aichef.domain.AiChefRecipeDraft
import com.cookbook.app.aichef.domain.AiChefRequest
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.NutritionPerServing
import com.cookbook.app.domain.model.RecipeIngredient
import com.cookbook.app.domain.model.RecipeInstruction
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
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

class AiChefRepositoryTest {

    private class StaticTokenProvider(private val token: String?) : TokenProvider {
        override suspend fun currentAccessToken(): String? = token
        override suspend fun refreshAccessToken(): String? = null
    }

    @Test
    fun `generateRecipe posts filters to api ai recommend and decodes recipe with nutrition`() = runTest {
        var capturedPath: String? = null
        var capturedMethod: HttpMethod? = null
        var capturedBody = ""

        val engine = MockEngine { request ->
            capturedPath = request.url.encodedPath
            capturedMethod = request.method
            capturedBody = request.body.toByteArray().decodeToString()
            respond(
                content = """
                    {
                      "recipe": {
                        "title": "Miso Ginger Salmon Bowl",
                        "summary": "Savory weeknight bowl with roasted greens.",
                        "cuisines": ["Japanese"],
                        "mealSlots": ["dinner"],
                        "dietTags": ["gluten-free"],
                        "intolerances": [],
                        "servings": 2,
                        "prepMinutes": 15,
                        "cookMinutes": 20,
                        "imageUrl": "/images/recipes/placeholder.svg",
                        "inspirationReasoning": "Uses your salmon and miso pantry items.",
                        "ingredients": [
                          { "name": "salmon fillet", "amount": 300, "unit": "g", "usdaFdcId": 175167 }
                        ],
                        "instructions": [
                          { "stepNumber": 1, "text": "Glaze salmon with miso and roast." }
                        ],
                        "nutritionPerServing": {
                          "calories": 520,
                          "proteinG": 38,
                          "carbsG": 34,
                          "fatG": 24,
                          "sugarG": 6,
                          "source": "usda"
                        }
                      },
                      "nutritionMeta": {
                        "resolvedIngredients": [
                          { "index": 0, "name": "salmon fillet", "fdcId": 175167, "matchedDescription": "Salmon, raw" }
                        ],
                        "unresolvedIngredients": []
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
        val repo = HttpAiChefRepository(client)

        val result = repo.generateRecipe(
            AiChefRequest(
                mealSlot = MealSlot.Dinner,
                pantryIngredients = listOf("salmon", "miso"),
                dietTags = listOf("gluten-free"),
                macroTargets = AiChefMacroTargets(maxCalories = 600.0, minProteinG = 30.0),
            ),
        )

        assertTrue(result.isSuccess)
        assertEquals("/api/ai/recommend", capturedPath)
        assertEquals(HttpMethod.Post, capturedMethod)
        assertTrue(capturedBody.contains("\"mealSlot\":\"dinner\""))
        assertTrue(capturedBody.contains("\"pantryIngredients\":[\"salmon\",\"miso\"]"))
        val response = result.getOrThrow()
        assertEquals("Miso Ginger Salmon Bowl", response.recipe.title)
        assertEquals(520.0, response.recipe.nutritionPerServing?.calories ?: 0.0, 0.01)
        assertEquals(1, response.nutritionMeta.resolvedIngredients.size)
    }

    @Test
    fun `saveToCookbook posts ai source recipe to api cookbook`() = runTest {
        var capturedPath: String? = null
        var capturedBody = ""

        val engine = MockEngine { request ->
            capturedPath = request.url.encodedPath
            capturedBody = request.body.toByteArray().decodeToString()
            respond(
                content = """
                    {
                      "recipe": {
                        "id": "ai-saved-1",
                        "source": "ai",
                        "isPublic": false,
                        "title": "Miso Ginger Salmon Bowl",
                        "summary": "Savory weeknight bowl.",
                        "cuisines": ["Japanese"],
                        "mealSlots": ["dinner"],
                        "dietTags": ["gluten-free"],
                        "servings": 2,
                        "ingredients": [{ "name": "salmon fillet", "amount": 300, "unit": "g" }],
                        "instructions": [{ "stepNumber": 1, "text": "Roast salmon." }]
                      }
                    }
                """.trimIndent(),
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val client = CookBookHttpClientFactory.create(
            engine = engine,
            baseUrl = "https://cookbook.example.com",
            tokenProvider = StaticTokenProvider("jwt-token"),
            onSessionExpired = {},
        )
        val repo = HttpAiChefRepository(client)

        val result = repo.saveToCookbook(
            AiChefRecipeDraft(
                title = "Miso Ginger Salmon Bowl",
                summary = "Savory weeknight bowl.",
                cuisines = listOf("Japanese"),
                mealSlots = listOf(MealSlot.Dinner),
                dietTags = listOf("gluten-free"),
                servings = 2,
                inspirationReasoning = "Fits dinner.",
                ingredients = listOf(RecipeIngredient("salmon fillet", 300.0, "g")),
                instructions = listOf(RecipeInstruction(1, "Roast salmon.")),
                nutritionPerServing = NutritionPerServing(calories = 520.0, proteinG = 38.0),
            ),
        )

        assertTrue(result.isSuccess)
        assertEquals("/api/cookbook", capturedPath)
        assertTrue(capturedBody.contains("\"source\":\"ai\""))
        assertEquals("ai-saved-1", result.getOrThrow().id)
    }
}
