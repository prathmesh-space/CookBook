package com.cookbook.app.feed.ui

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.feed.domain.FeedRecipeItem
import com.cookbook.app.feed.domain.FeedSort
import com.cookbook.app.feed.domain.RecipeComment
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.SectionPixelIcon
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

@Composable
fun FeedScreen(
    viewModel: FeedViewModel,
    isSignedIn: Boolean,
    currentUserId: String?,
    onSignInClick: () -> Unit,
    onOpenRecipeDetail: (Recipe) -> Unit,
    onOpenCreatorProfile: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val typography = LocalPastoralTypography.current
    val context = LocalContext.current

    LaunchedEffect(Unit) {
        if (uiState.items.isEmpty() && !uiState.isLoading) {
            viewModel.refresh()
        }
    }

    Box(modifier = modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .scrollRibbon()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        SectionPixelIcon(CookBookDestination.Feed, sizeDp = 20.dp)
                        BasicText(
                            text = "Community Feed",
                            style = typography.displayTitle.copy(color = PastoralColors.Ink),
                        )
                    }
                    PixelKeycap(
                        onClick = viewModel::refresh,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        BasicText("Refresh", style = typography.pixelTag.copy(color = PastoralColors.Ink))
                    }
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FeedSort.entries.forEach { sortOption ->
                        val selected = uiState.sort == sortOption
                        PixelKeycap(
                            onClick = { viewModel.setSort(sortOption) },
                            containerColor = if (selected) PastoralColors.Honey else PastoralColors.ParchmentHi,
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            BasicText(
                                text = sortOption.label,
                                style = typography.pixelTag.copy(
                                    color = PastoralColors.Ink,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                ),
                            )
                        }
                    }
                }
            }

            val error = uiState.errorMessage
            if (!error.isNullOrBlank()) {
                item {
                    PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            BasicText(
                                text = error,
                                style = typography.body.copy(color = PastoralColors.Crimson),
                                modifier = Modifier.weight(1f),
                            )
                            PixelKeycap(
                                onClick = viewModel::clearError,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            ) {
                                BasicText("Dismiss", style = typography.pixelTag.copy(color = PastoralColors.Ink))
                            }
                        }
                    }
                }
            }

            if (uiState.isLoading && uiState.items.isEmpty()) {
                item {
                    PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
                        BasicText(
                            text = "Loading community recipes...",
                            style = typography.body.copy(color = PastoralColors.InkMuted),
                        )
                    }
                }
            } else if (uiState.items.isEmpty()) {
                item {
                    PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
                        BasicText(
                            text = "No published recipes in the feed yet.",
                            style = typography.body.copy(color = PastoralColors.InkMuted),
                        )
                    }
                }
            } else {
                items(uiState.items, key = { it.recipe.id }) { item ->
                    FeedRecipeCard(
                        item = item,
                        onOpenRecipe = { onOpenRecipeDetail(item.recipe) },
                        onOpenCreator = {
                            item.creator.username?.let(onOpenCreatorProfile)
                        },
                        onToggleLike = {
                            if (isSignedIn) {
                                viewModel.toggleLike(item.recipe.id)
                            } else {
                                onSignInClick()
                            }
                        },
                        onOpenComments = { viewModel.openComments(item) },
                        onShare = {
                            val shareText = FeedViewModel.buildShareText(item)
                            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_SUBJECT, item.recipe.title)
                                putExtra(Intent.EXTRA_TEXT, shareText)
                            }
                            context.startActivity(Intent.createChooser(sendIntent, "Share Recipe"))
                        },
                    )
                }

                if (uiState.hasMorePages) {
                    item {
                        PixelKeycap(
                            onClick = viewModel::loadNextPage,
                            enabled = !uiState.isLoadingMore,
                            containerColor = PastoralColors.ParchmentHi,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            BasicText(
                                text = if (uiState.isLoadingMore) "Loading..." else "Load More Recipes",
                                style = typography.body.copy(color = PastoralColors.Ink),
                            )
                        }
                    }
                }
            }
        }

        val commentTarget = uiState.activeCommentItem
        if (commentTarget != null) {
            CommentsModalSheet(
                item = commentTarget,
                comments = uiState.activeComments,
                isLoading = uiState.isLoadingComments,
                isSubmitting = uiState.isSubmittingComment,
                draft = uiState.commentDraft,
                isSignedIn = isSignedIn,
                currentUserId = currentUserId,
                onDraftChange = viewModel::updateCommentDraft,
                onSubmit = viewModel::submitComment,
                onDeleteComment = viewModel::deleteComment,
                onSignInClick = onSignInClick,
                onClose = viewModel::closeComments,
            )
        }
    }
}

@Composable
private fun FeedRecipeCard(
    item: FeedRecipeItem,
    onOpenRecipe: () -> Unit,
    onOpenCreator: () -> Unit,
    onToggleLike: () -> Unit,
    onOpenComments: () -> Unit,
    onShare: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    val creatorUsername = item.creator.username

    PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .then(
                        if (!creatorUsername.isNullOrBlank()) {
                            Modifier.clickable(onClick = onOpenCreator)
                        } else {
                            Modifier
                        },
                    ),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    BasicText(
                        text = item.creator.displayName,
                        style = typography.body.copy(
                            color = PastoralColors.Ink,
                            fontWeight = FontWeight.Bold,
                        ),
                    )
                    if (!creatorUsername.isNullOrBlank()) {
                        BasicText(
                            text = "@$creatorUsername",
                            style = typography.pixelTag.copy(color = PastoralColors.Sage),
                        )
                    }
                }
                if (!creatorUsername.isNullOrBlank()) {
                    BasicText(
                        text = "View Profile →",
                        style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                    )
                }
            }

            if (!item.recipe.imageUrl.isNullOrBlank()) {
                AsyncImage(
                    model = item.recipe.imageUrl,
                    contentDescription = item.recipe.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(160.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                        .clickable(onClick = onOpenRecipe),
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onOpenRecipe),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                BasicText(
                    text = item.recipe.title,
                    style = typography.displayLabel.copy(color = PastoralColors.Ink),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (item.recipe.summary.isNotBlank()) {
                    BasicText(
                        text = item.recipe.summary,
                        style = typography.body.copy(color = PastoralColors.InkMuted),
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                PixelKeycap(
                    onClick = onToggleLike,
                    containerColor = if (item.likedByMe) PastoralColors.Honey else PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(
                        text = "${if (item.likedByMe) "♥" else "♡"} ${item.likeCount}",
                        style = typography.pixelTag.copy(color = PastoralColors.Ink),
                    )
                }
                PixelKeycap(
                    onClick = onOpenComments,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(
                        text = "Comments (${item.commentCount})",
                        style = typography.pixelTag.copy(color = PastoralColors.Ink),
                    )
                }
                PixelKeycap(
                    onClick = onShare,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(
                        text = "Share",
                        style = typography.pixelTag.copy(color = PastoralColors.Ink),
                    )
                }
            }
        }
    }
}

@Composable
private fun CommentsModalSheet(
    item: FeedRecipeItem,
    comments: List<RecipeComment>,
    isLoading: Boolean,
    isSubmitting: Boolean,
    draft: String,
    isSignedIn: Boolean,
    currentUserId: String?,
    onDraftChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onDeleteComment: (String) -> Unit,
    onSignInClick: () -> Unit,
    onClose: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PastoralColors.Bark.copy(alpha = 0.55f))
            .padding(16.dp),
        contentAlignment = Alignment.Center,
    ) {
        PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicText(
                        text = "Comments • ${item.recipe.title}",
                        style = typography.displayLabel.copy(color = PastoralColors.Ink),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    PixelKeycap(
                        onClick = onClose,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        BasicText("Close", style = typography.pixelTag.copy(color = PastoralColors.Ink))
                    }
                }

                if (isLoading) {
                    BasicText(
                        text = "Loading comments...",
                        style = typography.body.copy(color = PastoralColors.InkMuted),
                    )
                } else if (comments.isEmpty()) {
                    BasicText(
                        text = "No comments yet. Start the conversation!",
                        style = typography.body.copy(color = PastoralColors.InkMuted),
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        comments.forEach { comment ->
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(PastoralColors.SandSlot, RoundedCornerShape(2.dp))
                                    .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                                    .padding(8.dp),
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        BasicText(
                                            text = "${comment.displayName} (@${comment.username})",
                                            style = typography.pixelTag.copy(
                                                color = PastoralColors.Ink,
                                                fontWeight = FontWeight.Bold,
                                            ),
                                        )
                                        if (currentUserId != null && currentUserId == comment.userId) {
                                            BasicText(
                                                text = "Delete",
                                                style = typography.pixelTag.copy(color = PastoralColors.Crimson),
                                                modifier = Modifier.clickable { onDeleteComment(comment.id) },
                                            )
                                        }
                                    }
                                    BasicText(
                                        text = comment.body,
                                        style = typography.body.copy(color = PastoralColors.Ink),
                                    )
                                }
                            }
                        }
                    }
                }

                if (isSignedIn) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        PastoralTextField(
                            value = draft,
                            onValueChange = onDraftChange,
                            placeholder = "Write a comment...",
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        PixelKeycap(
                            onClick = onSubmit,
                            enabled = !isSubmitting && draft.trim().isNotEmpty(),
                            containerColor = PastoralColors.Sage,
                        ) {
                            BasicText(
                                text = if (isSubmitting) "..." else "Post",
                                style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                            )
                        }
                    }
                } else {
                    PixelKeycap(
                        onClick = onSignInClick,
                        containerColor = PastoralColors.Honey,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        BasicText(
                            text = "Sign in to comment",
                            style = typography.pixelTag.copy(color = PastoralColors.Ink),
                        )
                    }
                }
            }
        }
    }
}
