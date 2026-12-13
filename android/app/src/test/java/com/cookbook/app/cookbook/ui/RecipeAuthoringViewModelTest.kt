package com.cookbook.app.cookbook.ui

import com.cookbook.app.cookbook.data.CookbookApiClient
import com.cookbook.app.cookbook.data.CookbookLocalStore
import com.cookbook.app.cookbook.data.CookbookRepository
import com.cookbook.app.cookbook.domain.AdaptedFrom
import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeIngredient
import com.cookbook.app.cookbook.domain.RecipeInstruction
import com.cookbook.app.cookbook.domain.RecipeNote
import com.cookbook.app.cookbook.media.CompressedCoverImage
import com.cookbook.app.cookbook.media.CoverImageProcessor
import com.cookbook.app.navigation.SharedRecipeInput
import com.cookbook.app.network.CookBookHttpClientFactory
import com.cookbook.app.network.TokenProvider
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.encodeToString
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RecipeAuthoringViewModelTest {

    private val testDispatcher = StandardTestDispatcher()
    private val json = CookBookHttpClientFactory.defaultJson
    private val tokenProvider = object : TokenProvider {
        override suspend fun currentAccessToken(): String = "token"
        override suspend fun refreshAccessToken(): String? = null
    }

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `validates required recipe fields before submitting`() = runTest(testDispatcher) {
        var apiCalled = false
        val repo = createRepository(
            handler = {
                apiCalled = true
                respondError(HttpStatusCode.InternalServerError)
            },
        )
        val vm = RecipeAuthoringViewModel(repo)
        vm.startCreate()
        vm.updateTitle("A")
        vm.updateServings("0")
        vm.updateSourceUrl("ftp://bad-scheme.example")
        vm.submit()
        advanceUntilIdle()

        assertFalse(apiCalled)
        val state = vm.state.value
        assertNotNull(state.fieldErrors["title"])
        assertNotNull(state.fieldErrors["servings"])
        assertNotNull(state.fieldErrors["sourceUrl"])
        assertNotNull(state.fieldErrors["ingredients"])
        assertNotNull(state.fieldErrors["instructions"])
        assertNotNull(state.errorMessage)
    }

    @Test
    fun `creates variation with sourceRecipeId and saves edited variation`() = runTest(testDispatcher) {
        val original = Recipe(
            id = "pub-1",
            source = "imported",
            isPublic = false,
            title = "Crispy Chili Oil Noodles",
            summary = "Spicy noodles",
            servings = 2,
            sourceUrl = "https://example.com/noodles",
            ingredients = listOf(RecipeIngredient("Noodles", 200.0, "g")),
            instructions = listOf(RecipeInstruction(1, "Boil noodles and toss with chili oil.")),
        )
        val createdVariation = original.copy(
            id = "var-1",
            source = "custom",
            sourceRecipeId = "pub-1",
            adaptedFrom = AdaptedFrom("pub-1", "Crispy Chili Oil Noodles"),
            title = "Crispy Chili Oil Noodles (Variation)",
            sourceUrl = null,
        )

        var lastRequestBody = ""
        val repo = createRepository(
            handler = { request ->
                lastRequestBody = request.body.toByteArray().decodeToString()
                val headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                when {
                    request.url.encodedPath == "/api/cookbook" && request.method == HttpMethod.Post -> respond(
                        content = """{"recipe":${json.encodeToString(createdVariation)}}""",
                        status = HttpStatusCode.Created,
                        headers = headers,
                    )
                    else -> respondError(HttpStatusCode.NotFound)
                }
            },
        )

        val vm = RecipeAuthoringViewModel(repo)
        vm.startVariation(original)
        assertEquals("Crispy Chili Oil Noodles (Variation)", vm.state.value.title)
        assertEquals("pub-1", vm.state.value.sourceRecipeId)

        vm.submit()
        advanceUntilIdle()

        assertTrue(lastRequestBody.contains("\"source\":\"custom\""))
        assertTrue(lastRequestBody.contains("\"sourceRecipeId\":\"pub-1\""))
        assertEquals("var-1", vm.state.value.savedRecipe?.id)
        assertNull(vm.state.value.errorMessage)
    }

    @Test
    fun `imports shared url into draft and saves as imported recipe`() = runTest(testDispatcher) {
        val importedRecipe = Recipe(
            id = "imp-1",
            source = "imported",
            title = "Shakshuka",
            summary = "Poached eggs in spiced tomato sauce",
            servings = 4,
            sourceUrl = "https://example.com/shakshuka",
            ingredients = listOf(RecipeIngredient("Eggs", 4.0, "whole")),
            instructions = listOf(RecipeInstruction(1, "Simmer tomatoes and poach eggs.")),
        )

        var saveRequestBody = ""
        val repo = createRepository(
            handler = { request ->
                val headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                when {
                    request.url.encodedPath == "/api/cookbook/import" && request.method == HttpMethod.Post -> respond(
                        content = """{"draft":{"title":"Shakshuka","summary":"Poached eggs in spiced tomato sauce","servings":4,"sourceUrl":"https://example.com/shakshuka","ingredients":[{"name":"Eggs","amount":4.0,"unit":"whole"}],"instructions":[{"stepNumber":1,"text":"Simmer tomatoes and poach eggs."}]},"extractionMethod":"json_ld"}""",
                        status = HttpStatusCode.OK,
                        headers = headers,
                    )
                    request.url.encodedPath == "/api/cookbook" && request.method == HttpMethod.Post -> {
                        saveRequestBody = request.body.toByteArray().decodeToString()
                        respond(
                            content = """{"recipe":${json.encodeToString(importedRecipe)}}""",
                            status = HttpStatusCode.Created,
                            headers = headers,
                        )
                    }
                    else -> respondError(HttpStatusCode.NotFound)
                }
            },
        )

        val vm = RecipeAuthoringViewModel(repo)
        vm.startImport(SharedRecipeInput.Url("https://example.com/shakshuka"))
        advanceUntilIdle()

        assertTrue(vm.state.value.hasImportedDraft)
        assertEquals("Shakshuka", vm.state.value.title)
        assertEquals("https://example.com/shakshuka", vm.state.value.sourceUrl)

        vm.submit()
        advanceUntilIdle()

        assertTrue(saveRequestBody.contains("\"source\":\"imported\""))
        assertEquals("imp-1", vm.state.value.savedRecipe?.id)
    }

    @Test
    fun `surfaces import and cover image upload errors without losing draft`() = runTest(testDispatcher) {
        val repo = createRepository(
            handler = { request ->
                val headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                when (request.url.encodedPath) {
                    "/api/cookbook/import" -> respond(
                        content = """{"error":{"code":"blocked_url","message":"URL could not be fetched safely."}}""",
                        status = HttpStatusCode.UnprocessableEntity,
                        headers = headers,
                    )
                    else -> respondError(HttpStatusCode.NotFound)
                }
            },
            coverImageProcessor = object : CoverImageProcessor {
                override suspend fun processUri(uriString: String) =
                    Result.failure<CompressedCoverImage>(IllegalStateException("Cover image exceeds 1 MB limit."))
            },
        )

        val vm = RecipeAuthoringViewModel(repo)
        vm.startImport()
        vm.updateImportUrl("https://blocked.example/recipe")
        vm.runImport()
        advanceUntilIdle()

        assertFalse(vm.state.value.hasImportedDraft)
        assertEquals("URL could not be fetched safely.", vm.state.value.errorMessage)

        vm.startCreate()
        vm.updateTitle("My Lemon Tart")
        vm.uploadCoverImage("content://media/123")
        advanceUntilIdle()

        assertEquals("My Lemon Tart", vm.state.value.title)
        assertEquals("Cover image exceeds 1 MB limit.", vm.state.value.errorMessage)
    }

    private fun createRepository(
        handler: suspend io.ktor.client.engine.mock.MockRequestHandleScope.(io.ktor.client.request.HttpRequestData) -> io.ktor.client.request.HttpResponseData,
        coverImageProcessor: CoverImageProcessor? = null,
    ): CookbookRepository {
        val engine = MockEngine(
            io.ktor.client.engine.mock.MockEngineConfig().apply {
                dispatcher = testDispatcher
                addHandler(handler)
            },
        )
        return CookbookRepository(
            api = CookbookApiClient(
                CookBookHttpClientFactory.create(engine, "https://cookbook.test", tokenProvider, {}),
            ),
            localStore = FakeCookbookLocalStore(),
            coverImageProcessor = coverImageProcessor,
        )
    }
}

private class FakeCookbookLocalStore : CookbookLocalStore {
    private val recipes = MutableStateFlow<Map<String, Recipe>>(emptyMap())
    private val notes = MutableStateFlow<Map<String, RecipeNote>>(emptyMap())
    private val logs = MutableStateFlow<Map<String, List<CookLog>>>(emptyMap())

    override fun observeRecipes(): Flow<List<Recipe>> = recipes.map { it.values.toList() }
    override fun observeRecipe(recipeId: String): Flow<Recipe?> = recipes.map { it[recipeId] }
    override fun observeNote(recipeId: String): Flow<RecipeNote?> = notes.map { it[recipeId] }
    override fun observeCookLogs(recipeId: String): Flow<List<CookLog>> = logs.map { it[recipeId].orEmpty() }
    override suspend fun replaceAllRecipes(items: List<Recipe>) {
        recipes.value = items.associateBy { it.id }
    }
    override suspend fun upsertRecipe(recipe: Recipe) {
        recipes.value = recipes.value + (recipe.id to recipe)
    }
    override suspend fun upsertNote(note: RecipeNote) {
        notes.value = notes.value + (note.recipeId to note)
    }
    override suspend fun deleteNote(recipeId: String) {
        notes.value = notes.value - recipeId
    }
    override suspend fun replaceCookLogs(recipeId: String, logs: List<CookLog>) {
        this.logs.value = this.logs.value + (recipeId to logs)
    }
    override suspend fun upsertCookLog(log: CookLog) {}
    override suspend fun deleteCookLog(recipeId: String, logId: String) {}
}
