package com.cookbook.app.cookbook.data.local

import com.cookbook.app.cookbook.data.CookbookLocalStore
import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeNote
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class RoomCookbookLocalStore(
    private val dao: CookbookDao,
) : CookbookLocalStore {
    override fun observeRecipes(): Flow<List<Recipe>> =
        dao.observeRecipes().map { rows -> rows.map { it.toDomain() } }

    override fun observeRecipe(recipeId: String): Flow<Recipe?> =
        dao.observeRecipe(recipeId).map { it?.toDomain() }

    override fun observeNote(recipeId: String): Flow<RecipeNote?> =
        dao.observeNote(recipeId).map { it?.toDomain() }

    override fun observeCookLogs(recipeId: String): Flow<List<CookLog>> =
        dao.observeCookLogs(recipeId).map { rows -> rows.map { it.toDomain() } }

    override suspend fun replaceAllRecipes(items: List<Recipe>) {
        dao.replaceAllRecipes(items.map(CookbookRecipeEntity::fromDomain))
    }

    override suspend fun upsertRecipe(recipe: Recipe) {
        dao.upsertRecipe(CookbookRecipeEntity.fromDomain(recipe))
    }

    override suspend fun upsertNote(note: RecipeNote) {
        dao.upsertNote(RecipeNoteEntity.fromDomain(note))
    }

    override suspend fun deleteNote(recipeId: String) {
        dao.deleteNote(recipeId)
    }

    override suspend fun replaceCookLogs(recipeId: String, logs: List<CookLog>) {
        dao.replaceCookLogsForRecipe(recipeId, logs.map(CookLogEntity::fromDomain))
    }

    override suspend fun upsertCookLog(log: CookLog) {
        dao.upsertCookLog(CookLogEntity.fromDomain(log))
    }

    override suspend fun deleteCookLog(recipeId: String, logId: String) {
        dao.deleteCookLog(logId)
    }
}
