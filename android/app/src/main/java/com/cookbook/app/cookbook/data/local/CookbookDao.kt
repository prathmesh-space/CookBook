package com.cookbook.app.cookbook.data.local

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface CookbookDao {
    @Query("SELECT * FROM cookbook_recipes ORDER BY updatedAt DESC, title ASC")
    fun observeRecipes(): Flow<List<CookbookRecipeEntity>>

    @Query("SELECT * FROM cookbook_recipes WHERE id = :recipeId")
    fun observeRecipe(recipeId: String): Flow<CookbookRecipeEntity?>

    @Query("DELETE FROM cookbook_recipes")
    suspend fun deleteAllRecipes()

    @Upsert
    suspend fun upsertRecipes(items: List<CookbookRecipeEntity>)

    @Upsert
    suspend fun upsertRecipe(item: CookbookRecipeEntity)

    @Transaction
    suspend fun replaceAllRecipes(items: List<CookbookRecipeEntity>) {
        deleteAllRecipes()
        upsertRecipes(items)
    }

    @Query("SELECT * FROM cookbook_private_notes WHERE recipeId = :recipeId")
    fun observeNote(recipeId: String): Flow<RecipeNoteEntity?>

    @Upsert
    suspend fun upsertNote(note: RecipeNoteEntity)

    @Query("DELETE FROM cookbook_private_notes WHERE recipeId = :recipeId")
    suspend fun deleteNote(recipeId: String)

    @Query("SELECT * FROM cookbook_cook_logs WHERE recipeId = :recipeId ORDER BY cookedAt DESC")
    fun observeCookLogs(recipeId: String): Flow<List<CookLogEntity>>

    @Query("DELETE FROM cookbook_cook_logs WHERE recipeId = :recipeId")
    suspend fun deleteCookLogsForRecipe(recipeId: String)

    @Upsert
    suspend fun upsertCookLogs(logs: List<CookLogEntity>)

    @Upsert
    suspend fun upsertCookLog(log: CookLogEntity)

    @Query("DELETE FROM cookbook_cook_logs WHERE id = :logId")
    suspend fun deleteCookLog(logId: String)

    @Transaction
    suspend fun replaceCookLogsForRecipe(recipeId: String, logs: List<CookLogEntity>) {
        deleteCookLogsForRecipe(recipeId)
        upsertCookLogs(logs)
    }
}
