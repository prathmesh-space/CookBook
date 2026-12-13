package com.cookbook.app.feed.ui

import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.feed.data.FeedRepository
import com.cookbook.app.feed.domain.FeedCreatorSummary
import com.cookbook.app.feed.domain.FeedPageResult
import com.cookbook.app.feed.domain.FeedRecipeItem
import com.cookbook.app.feed.domain.FeedSort
import com.cookbook.app.feed.domain.RecipeComment
import com.cookbook.app.feed.domain.RecipeLikesSummary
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
class FeedViewModelTest {

    private val testDispatcher = StandardTestDispatcher()

    private class FakeFeedRepository : FeedRepository {
        val sortsRequested = mutableListOf<FeedSort>()
        var page1 = FeedPageResult(
            items = listOf(
                FeedRecipeItem(
                    recipe = Recipe(id = "r1", title = "Garlic Noodles", summary = "Quick umami noodles", servings = 2),
                    creator = FeedCreatorSummary(username = "chef_aria", displayName = "Aria", avatarUrl = null),
                    likeCount = 5,
                    likedByMe = false,
                    commentCount = 1,
                ),
            ),
            totalCount = 2,
            page = 1,
            pageSize = 12,
            totalPages = 2,
            sort = FeedSort.Newest,
        )
        var page2 = FeedPageResult(
            items = listOf(
                FeedRecipeItem(
                    recipe = Recipe(id = "r2", title = "Matcha Loaf", servings = 8),
                    creator = FeedCreatorSummary(username = "baker_sam", displayName = "Sam", avatarUrl = null),
                    likeCount = 9,
                    likedByMe = true,
                    commentCount = 0,
                ),
            ),
            totalCount = 2,
            page = 2,
            pageSize = 12,
            totalPages = 2,
            sort = FeedSort.Newest,
        )
        var comments = mutableListOf(
            RecipeComment(
                id = "c1",
                recipeId = "r1",
                userId = "u2",
                username = "baker_sam",
                displayName = "Sam",
                avatarUrl = null,
                body = "So good!",
                createdAt = "2026-12-11T09:00:00Z",
                updatedAt = "2026-12-11T09:00:00Z",
            ),
        )

        override suspend fun queryFeed(sort: FeedSort, page: Int, pageSize: Int): Result<FeedPageResult> {
            sortsRequested.add(sort)
            return Result.success(if (page == 2) page2 else page1.copy(sort = sort))
        }

        override suspend fun setRecipeLiked(recipeId: String, liked: Boolean): Result<RecipeLikesSummary> {
            return Result.success(
                RecipeLikesSummary(
                    recipeId = recipeId,
                    likeCount = if (liked) 6 else 5,
                    likedByMe = liked,
                ),
            )
        }

        override suspend fun listComments(recipeId: String): Result<List<RecipeComment>> =
            Result.success(comments.toList())

        override suspend fun createComment(recipeId: String, body: String): Result<RecipeComment> {
            val created = RecipeComment(
                id = "c2",
                recipeId = recipeId,
                userId = "u1",
                username = "me",
                displayName = "Me",
                avatarUrl = null,
                body = body,
                createdAt = "2026-12-11T10:00:00Z",
                updatedAt = "2026-12-11T10:00:00Z",
            )
            comments.add(created)
            return Result.success(created)
        }

        override suspend fun deleteComment(recipeId: String, commentId: String): Result<Unit> {
            comments.removeAll { it.id == commentId }
            return Result.success(Unit)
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
    fun `refresh, loadNextPage, and setSort manage paginated feed items`() = runTest {
        val repo = FakeFeedRepository()
        val vm = FeedViewModel(repo)

        vm.refresh()
        advanceUntilIdle()
        assertEquals(1, vm.uiState.value.items.size)
        assertTrue(vm.uiState.value.hasMorePages)

        vm.loadNextPage()
        advanceUntilIdle()
        assertEquals(2, vm.uiState.value.items.size)
        assertFalse(vm.uiState.value.hasMorePages)

        vm.setSort(FeedSort.MostLiked)
        advanceUntilIdle()
        assertEquals(FeedSort.MostLiked, vm.uiState.value.sort)
        assertEquals(listOf(FeedSort.Newest, FeedSort.Newest, FeedSort.MostLiked), repo.sortsRequested)
    }

    @Test
    fun `toggleLike updates item likeCount and likedByMe`() = runTest {
        val repo = FakeFeedRepository()
        val vm = FeedViewModel(repo)
        vm.refresh()
        advanceUntilIdle()

        vm.toggleLike("r1")
        advanceUntilIdle()

        val updated = vm.uiState.value.items.first { it.recipe.id == "r1" }
        assertTrue(updated.likedByMe)
        assertEquals(6, updated.likeCount)
    }

    @Test
    fun `openComments, submitComment, and deleteComment update comments and count`() = runTest {
        val repo = FakeFeedRepository()
        val vm = FeedViewModel(repo)
        vm.refresh()
        advanceUntilIdle()

        vm.openComments(vm.uiState.value.items.single())
        advanceUntilIdle()
        assertEquals(1, vm.uiState.value.activeComments.size)

        vm.updateCommentDraft("Added chili oil!")
        vm.submitComment()
        advanceUntilIdle()

        assertEquals(2, vm.uiState.value.activeComments.size)
        assertEquals("", vm.uiState.value.commentDraft)
        assertEquals(2, vm.uiState.value.items.single().commentCount)

        vm.deleteComment("c2")
        advanceUntilIdle()
        assertEquals(1, vm.uiState.value.activeComments.size)
        assertEquals(1, vm.uiState.value.items.single().commentCount)
    }

    @Test
    fun `buildShareText includes recipe title and canonical catalog url`() {
        val item = FeedRecipeItem(
            recipe = Recipe(id = "r1", title = "Garlic Noodles", summary = "Quick umami noodles", servings = 2),
            creator = FeedCreatorSummary(username = "chef_aria", displayName = "Aria", avatarUrl = null),
            likeCount = 5,
            likedByMe = false,
            commentCount = 1,
        )

        val text = FeedViewModel.buildShareText(item)

        assertTrue(text.contains("Garlic Noodles"))
        assertTrue(text.contains("https://cookbook.app/catalog/r1"))
    }
}
