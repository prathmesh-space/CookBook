package com.cookbook.app.profile.domain

import com.cookbook.app.domain.model.Recipe
import kotlinx.serialization.Serializable

@Serializable
data class SocialLinks(
    val website: String? = null,
    val instagram: String? = null,
    val youtube: String? = null,
    val tiktok: String? = null,
)

@Serializable
data class UserProfile(
    val id: String,
    val email: String = "",
    val displayName: String = "",
    val username: String? = null,
    val bio: String? = null,
    val socialLinks: SocialLinks = SocialLinks(),
    val topRecipeIds: List<String> = emptyList(),
    val avatarUrl: String? = null,
    val dietaryPreferences: List<String> = emptyList(),
)

@Serializable
data class PublicProfileStats(
    val publishedRecipesCount: Int = 0,
    val likesReceivedCount: Int = 0,
)

@Serializable
data class PublicProfile(
    val id: String,
    val username: String,
    val displayName: String = "",
    val avatarUrl: String? = null,
    val bio: String? = null,
    val socialLinks: SocialLinks = SocialLinks(),
    val stats: PublicProfileStats = PublicProfileStats(),
    val topRecipes: List<Recipe> = emptyList(),
    val publishedRecipes: List<Recipe> = emptyList(),
)

@Serializable
data class ProfileUpdateRequest(
    val displayName: String? = null,
    val username: String? = null,
    val bio: String? = null,
    val socialLinks: SocialLinks? = null,
    val avatarUrl: String? = null,
    val dietaryPreferences: List<String>? = null,
)
