package com.cookbook.app.profile.ui

import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.profile.data.ProfileRepository
import com.cookbook.app.profile.domain.ProfileUpdateRequest
import com.cookbook.app.profile.domain.PublicProfile
import com.cookbook.app.profile.domain.PublicProfileStats
import com.cookbook.app.profile.domain.SocialLinks
import com.cookbook.app.profile.domain.UserProfile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ProfileViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private class FakeProfileRepository : ProfileRepository {
        var ownProfile = UserProfile(
            id = "u-1",
            email = "aria@example.com",
            displayName = "Aria Chen",
            username = "chef_aria",
            bio = "Home cook",
            socialLinks = SocialLinks(website = "https://ariacooks.com"),
            topRecipeIds = listOf("r-1"),
            avatarUrl = null,
        )
        var publicProfile = PublicProfile(
            id = "u-1",
            username = "chef_aria",
            displayName = "Aria Chen",
            avatarUrl = null,
            bio = "Home cook",
            socialLinks = SocialLinks(website = "https://ariacooks.com"),
            stats = PublicProfileStats(publishedRecipesCount = 2, likesReceivedCount = 12),
            topRecipes = listOf(Recipe(id = "r-1", title = "Miso Ramen", servings = 2)),
            publishedRecipes = listOf(
                Recipe(id = "r-1", title = "Miso Ramen", servings = 2),
                Recipe(id = "r-2", title = "Yuzu Tart", servings = 6),
            ),
        )
        var otherProfile = PublicProfile(
            id = "u-2",
            username = "baker_sam",
            displayName = "Sam Baker",
            avatarUrl = null,
            bio = "Bread & pastry",
            socialLinks = SocialLinks(),
            stats = PublicProfileStats(publishedRecipesCount = 1, likesReceivedCount = 8),
            topRecipes = emptyList(),
            publishedRecipes = listOf(Recipe(id = "r-3", title = "Focaccia", servings = 6)),
        )

        override suspend fun getOwnProfile(): Result<UserProfile> = Result.success(ownProfile)

        override suspend fun getPublicProfileByUsername(username: String): Result<PublicProfile> {
            return Result.success(if (username == "baker_sam") otherProfile else publicProfile)
        }

        override suspend fun updateProfile(request: ProfileUpdateRequest): Result<UserProfile> {
            ownProfile = ownProfile.copy(
                displayName = request.displayName ?: ownProfile.displayName,
                username = request.username ?: ownProfile.username,
                bio = request.bio,
                socialLinks = request.socialLinks ?: ownProfile.socialLinks,
            )
            publicProfile = publicProfile.copy(
                displayName = ownProfile.displayName,
                bio = ownProfile.bio,
                socialLinks = ownProfile.socialLinks,
            )
            return Result.success(ownProfile)
        }

        override suspend fun setTopRecipePinned(recipeId: String, pinned: Boolean): Result<UserProfile> {
            val updatedIds = if (pinned) {
                (ownProfile.topRecipeIds + recipeId).distinct().take(3)
            } else {
                ownProfile.topRecipeIds - recipeId
            }
            ownProfile = ownProfile.copy(topRecipeIds = updatedIds)
            publicProfile = publicProfile.copy(
                topRecipes = publicProfile.publishedRecipes.filter { it.id in updatedIds },
            )
            return Result.success(ownProfile)
        }

        override suspend fun uploadCompressedAvatar(uriString: String): Result<UserProfile> {
            ownProfile = ownProfile.copy(avatarUrl = "https://cdn.example.com/compressed.jpg")
            publicProfile = publicProfile.copy(avatarUrl = ownProfile.avatarUrl)
            return Result.success(ownProfile)
        }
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
    fun `loadOwnProfile marks isOwner true and loads top and authored recipes`() = runTest {
        val repo = FakeProfileRepository()
        val vm = ProfileViewModel(repo)

        vm.loadOwnProfile()
        advanceUntilIdle()

        val state = vm.uiState.value
        assertTrue(state.isOwner)
        assertEquals("chef_aria", state.publicProfile?.username)
        assertEquals(1, state.publicProfile?.topRecipes?.size)
        assertEquals(2, state.publicProfile?.publishedRecipes?.size)
    }

    @Test
    fun `loadPublicProfile for another creator marks isOwner false`() = runTest {
        val repo = FakeProfileRepository()
        val vm = ProfileViewModel(repo)

        vm.loadPublicProfile(username = "baker_sam", isSignedIn = true)
        advanceUntilIdle()

        val state = vm.uiState.value
        assertFalse(state.isOwner)
        assertEquals("Sam Baker", state.publicProfile?.displayName)
    }

    @Test
    fun `owner can edit profile, toggle Top 3 pin, and upload compressed avatar`() = runTest {
        val repo = FakeProfileRepository()
        val vm = ProfileViewModel(repo)
        vm.loadOwnProfile()
        advanceUntilIdle()

        vm.startEditing()
        vm.updateEditDisplayName("Aria C.")
        vm.updateEditBio("Fermentation & ramen")
        vm.updateEditInstagram("@aria_c")
        vm.saveProfileEdits()
        advanceUntilIdle()

        assertFalse(vm.uiState.value.isEditing)
        assertEquals("Aria C.", vm.uiState.value.publicProfile?.displayName)
        assertEquals("Fermentation & ramen", vm.uiState.value.publicProfile?.bio)

        vm.toggleTopPin("r-2")
        advanceUntilIdle()
        assertEquals(2, vm.uiState.value.publicProfile?.topRecipes?.size)

        vm.uploadAvatar("content://media/pick/1")
        advanceUntilIdle()
        assertEquals("https://cdn.example.com/compressed.jpg", vm.uiState.value.publicProfile?.avatarUrl)
    }
}
