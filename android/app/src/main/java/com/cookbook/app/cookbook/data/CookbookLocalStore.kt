package com.cookbook.app.cookbook.data

import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeNote
import kotlinx.coroutines.flow.Flow

interface CookbookLocalStore {
    fun observeRecipes(): Flow<List<Recipe>>
    fun observeRecipe(recipeId: String): Flow<Recipe?>
    fun observeNote(recipeId: String): Flow<RecipeNote?>
    fun observeCookLogs(recipeId: String): Flow<List<CookLog>>

    suspend fun replaceAllRecipes(items: List<Recipe>)
    suspend fun upsertRecipe(recipe: Recipe)
    suspend fun upsertNote(note: RecipeNote)
    suspend fun deleteNote(recipeId: String)
    suspend fun replaceCookLogs(recipeId: String, logs: List<CookLog>)
    suspend fun upsertCookLog(log: CookLog)
    suspend fun deleteCookLog(recipeId: String, logId: String)
}
