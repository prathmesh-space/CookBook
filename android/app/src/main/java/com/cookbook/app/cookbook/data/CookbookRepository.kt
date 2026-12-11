package com.cookbook.app.cookbook.data

import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeNote
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow

class CookbookRepository(
    private val api: CookbookApiClient,
    private val localStore: CookbookLocalStore,
) {
    fun observeRecipes(): Flow<List<Recipe>> = localStore.observeRecipes()

    fun observeRecipe(recipeId: String): Flow<Recipe?> = localStore.observeRecipe(recipeId)

    fun observeNote(recipeId: String): Flow<RecipeNote?> = localStore.observeNote(recipeId)

    fun observeCookLogs(recipeId: String): Flow<List<CookLog>> = localStore.observeCookLogs(recipeId)

    suspend fun refreshCookbook(): Result<Unit> = runCatchingExceptCancel {
        val result = api.getCookbook()
        localStore.replaceAllRecipes(result.items)
    }

    suspend fun refreshRecipeDetail(recipeId: String): Result<Unit> = runCatchingExceptCancel {
        val recipe = api.getCookbookRecipe(recipeId)
        localStore.upsertRecipe(recipe)

        val note = api.getPrivateNote(recipeId)
        if (note != null) {
            localStore.upsertNote(note)
        } else {
            localStore.deleteNote(recipeId)
        }

        val logs = api.getCookLogs(recipeId)
        localStore.replaceCookLogs(recipeId, logs)
    }

    suspend fun setFavorite(recipeId: String, isFavorite: Boolean): Result<Recipe> =
        runCatchingExceptCancel {
            val updated = api.setFavorite(recipeId, isFavorite)
            localStore.upsertRecipe(updated)
            updated
        }

    suspend fun savePrivateNote(recipeId: String, noteText: String): Result<RecipeNote> =
        runCatchingExceptCancel {
            val saved = api.upsertPrivateNote(recipeId, noteText)
            localStore.upsertNote(saved)
            saved
        }

    suspend fun deletePrivateNote(recipeId: String): Result<Unit> = runCatchingExceptCancel {
        api.deletePrivateNote(recipeId)
        localStore.deleteNote(recipeId)
    }

    suspend fun addCookLog(recipeId: String, note: String? = null): Result<CookLog> =
        runCatchingExceptCancel {
            val created = api.createCookLog(recipeId, note)
            localStore.upsertCookLog(created)
            created
        }

    suspend fun deleteCookLog(recipeId: String, logId: String): Result<Unit> =
        runCatchingExceptCancel {
            api.deleteCookLog(recipeId, logId)
            localStore.deleteCookLog(recipeId, logId)
        }

    private inline fun <T> runCatchingExceptCancel(block: () -> T): Result<T> {
        return try {
            Result.success(block())
        } catch (cancel: CancellationException) {
            throw cancel
        } catch (t: Throwable) {
            Result.failure(t)
        }
    }
}
