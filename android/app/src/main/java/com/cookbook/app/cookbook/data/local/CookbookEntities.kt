package com.cookbook.app.cookbook.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey
import com.cookbook.app.cookbook.domain.AdaptedFrom
import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.NutritionPerServing
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeIngredient
import com.cookbook.app.cookbook.domain.RecipeInstruction
import com.cookbook.app.cookbook.domain.RecipeNote
import com.cookbook.app.network.CookBookHttpClientFactory
import kotlinx.serialization.encodeToString

@Entity(tableName = "cookbook_recipes")
data class CookbookRecipeEntity(
    @PrimaryKey val id: String,
    val ownerId: String?,
    val source: String,
    val isPublic: Boolean,
    val sourceRecipeId: String?,
    val adaptedFromJson: String?,
    val authorName: String?,
    val authorUsername: String?,
    val authorAvatarUrl: String?,
    val title: String,
    val summary: String,
    val cuisinesJson: String,
    val mealSlotsJson: String,
    val dietTagsJson: String,
    val intolerancesJson: String,
    val servings: Int,
    val prepMinutes: Int?,
    val cookMinutes: Int?,
    val imageUrl: String?,
    val sourceUrl: String?,
    val ingredientsJson: String,
    val instructionsJson: String,
    val nutritionJson: String?,
    val isFavorite: Boolean,
    val createdAt: String,
    val updatedAt: String,
) {
    fun toDomain(): Recipe {
        val json = CookBookHttpClientFactory.defaultJson
        return Recipe(
            id = id,
            ownerId = ownerId,
            source = source,
            isPublic = isPublic,
            sourceRecipeId = sourceRecipeId,
            adaptedFrom = adaptedFromJson?.let { json.decodeFromString<AdaptedFrom>(it) },
            authorName = authorName,
            authorUsername = authorUsername,
            authorAvatarUrl = authorAvatarUrl,
            title = title,
            summary = summary,
            cuisines = json.decodeFromString<List<String>>(cuisinesJson),
            mealSlots = json.decodeFromString<List<String>>(mealSlotsJson),
            dietTags = json.decodeFromString<List<String>>(dietTagsJson),
            intolerances = json.decodeFromString<List<String>>(intolerancesJson),
            servings = servings,
            prepMinutes = prepMinutes,
            cookMinutes = cookMinutes,
            imageUrl = imageUrl,
            sourceUrl = sourceUrl,
            ingredients = json.decodeFromString<List<RecipeIngredient>>(ingredientsJson),
            instructions = json.decodeFromString<List<RecipeInstruction>>(instructionsJson),
            nutritionPerServing = nutritionJson?.let { json.decodeFromString<NutritionPerServing>(it) },
            isFavorite = isFavorite,
            createdAt = createdAt,
            updatedAt = updatedAt,
        )
    }

    companion object {
        fun fromDomain(recipe: Recipe): CookbookRecipeEntity {
            val json = CookBookHttpClientFactory.defaultJson
            return CookbookRecipeEntity(
                id = recipe.id,
                ownerId = recipe.ownerId,
                source = recipe.source,
                isPublic = recipe.isPublic,
                sourceRecipeId = recipe.sourceRecipeId,
                adaptedFromJson = recipe.adaptedFrom?.let { json.encodeToString(it) },
                authorName = recipe.authorName,
                authorUsername = recipe.authorUsername,
                authorAvatarUrl = recipe.authorAvatarUrl,
                title = recipe.title,
                summary = recipe.summary,
                cuisinesJson = json.encodeToString(recipe.cuisines),
                mealSlotsJson = json.encodeToString(recipe.mealSlots),
                dietTagsJson = json.encodeToString(recipe.dietTags),
                intolerancesJson = json.encodeToString(recipe.intolerances),
                servings = recipe.servings,
                prepMinutes = recipe.prepMinutes,
                cookMinutes = recipe.cookMinutes,
                imageUrl = recipe.imageUrl,
                sourceUrl = recipe.sourceUrl,
                ingredientsJson = json.encodeToString(recipe.ingredients),
                instructionsJson = json.encodeToString(recipe.instructions),
                nutritionJson = recipe.nutritionPerServing?.let { json.encodeToString(it) },
                isFavorite = recipe.isFavorite,
                createdAt = recipe.createdAt,
                updatedAt = recipe.updatedAt,
            )
        }
    }
}

@Entity(tableName = "cookbook_private_notes")
data class RecipeNoteEntity(
    @PrimaryKey val recipeId: String,
    val userId: String,
    val note: String,
    val createdAt: String,
    val updatedAt: String,
) {
    fun toDomain(): RecipeNote = RecipeNote(
        userId = userId,
        recipeId = recipeId,
        note = note,
        createdAt = createdAt,
        updatedAt = updatedAt,
    )

    companion object {
        fun fromDomain(note: RecipeNote): RecipeNoteEntity = RecipeNoteEntity(
            recipeId = note.recipeId,
            userId = note.userId,
            note = note.note,
            createdAt = note.createdAt,
            updatedAt = note.updatedAt,
        )
    }
}

@Entity(tableName = "cookbook_cook_logs")
data class CookLogEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val recipeId: String,
    val cookedAt: String,
    val note: String,
    val createdAt: String,
    val updatedAt: String,
) {
    fun toDomain(): CookLog = CookLog(
        id = id,
        userId = userId,
        recipeId = recipeId,
        cookedAt = cookedAt,
        note = note,
        createdAt = createdAt,
        updatedAt = updatedAt,
    )

    companion object {
        fun fromDomain(log: CookLog): CookLogEntity = CookLogEntity(
            id = log.id,
            userId = log.userId,
            recipeId = log.recipeId,
            cookedAt = log.cookedAt,
            note = log.note,
            createdAt = log.createdAt,
            updatedAt = log.updatedAt,
        )
    }
}
