package com.cookbook.app.profile.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.profile.domain.SocialLinks
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.SectionPixelIcon
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

@Composable
fun ProfileScreen(
    viewModel: ProfileViewModel,
    requestedUsername: String?,
    isSignedIn: Boolean,
    onOpenRecipeDetail: (Recipe) -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val typography = LocalPastoralTypography.current

    val avatarPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent(),
    ) { uri ->
        if (uri != null) {
            viewModel.uploadAvatar(uri.toString())
        }
    }

    LaunchedEffect(requestedUsername, isSignedIn) {
        if (!requestedUsername.isNullOrBlank()) {
            viewModel.loadPublicProfile(requestedUsername, isSignedIn = isSignedIn)
        } else if (isSignedIn) {
            viewModel.loadOwnProfile()
        }
    }

    val publicProfile = uiState.publicProfile
    val ownProfile = uiState.ownProfile
    val displayName = publicProfile?.displayName ?: ownProfile?.displayName ?: "CookBook Chef"
    val username = publicProfile?.username ?: ownProfile?.username
    val bio = publicProfile?.bio ?: ownProfile?.bio
    val avatarUrl = publicProfile?.avatarUrl ?: ownProfile?.avatarUrl
    val links = publicProfile?.socialLinks ?: ownProfile?.socialLinks ?: SocialLinks()
    val pinnedIds = ownProfile?.topRecipeIds ?: publicProfile?.topRecipes?.map { it.id }.orEmpty()

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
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
                SectionPixelIcon(CookBookDestination.Profile, sizeDp = 20.dp)
                BasicText(
                    text = if (uiState.isOwner) "My Profile" else "Creator Profile",
                    style = typography.displayTitle.copy(color = PastoralColors.Ink),
                )
            }
            if (uiState.isOwner) {
                PixelKeycap(
                    onClick = onSignOut,
                    containerColor = PastoralColors.Crimson,
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                ) {
                    BasicText(
                        text = "Sign out",
                        style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                    )
                }
            }
        }

        val error = uiState.errorMessage
        if (!error.isNullOrBlank()) {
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
                    Spacer(modifier = Modifier.width(8.dp))
                    PixelKeycap(
                        onClick = viewModel::clearError,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        BasicText("Dismiss", style = typography.pixelTag.copy(color = PastoralColors.Ink))
                    }
                }
            }
        }

        if (uiState.isLoading && publicProfile == null && ownProfile == null) {
            PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
                BasicText(
                    text = "Loading profile...",
                    style = typography.body.copy(color = PastoralColors.InkMuted),
                )
            }
            return@Column
        }

        PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(64.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(PastoralColors.SandSlot)
                            .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (!avatarUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = avatarUrl,
                                contentDescription = displayName,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        } else {
                            BasicText(
                                text = displayName.firstOrNull()?.uppercaseChar()?.toString() ?: "C",
                                style = typography.displayTitle.copy(color = PastoralColors.Ink),
                            )
                        }
                    }

                    Column(modifier = Modifier.weight(1f)) {
                        BasicText(
                            text = displayName,
                            style = typography.displayLabel.copy(color = PastoralColors.Ink),
                        )
                        if (!username.isNullOrBlank()) {
                            BasicText(
                                text = "@$username",
                                style = typography.pixelTag.copy(color = PastoralColors.Sage),
                            )
                        }
                        if (publicProfile != null) {
                            BasicText(
                                text = "${publicProfile.stats.publishedRecipesCount} Published • ${publicProfile.stats.likesReceivedCount} Likes",
                                style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                            )
                        }
                    }
                }

                if (!bio.isNullOrBlank()) {
                    BasicText(
                        text = bio,
                        style = typography.body.copy(color = PastoralColors.Ink),
                    )
                }

                SocialLinksRow(links)

                if (uiState.isOwner && !uiState.isEditing) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PixelKeycap(
                            onClick = viewModel::startEditing,
                            containerColor = PastoralColors.Honey,
                            modifier = Modifier.weight(1f),
                        ) {
                            BasicText(
                                text = "Edit Profile",
                                style = typography.pixelTag.copy(color = PastoralColors.Ink),
                            )
                        }
                        PixelKeycap(
                            onClick = { avatarPicker.launch("image/*") },
                            enabled = !uiState.isUploadingAvatar,
                            containerColor = PastoralColors.ParchmentHi,
                            modifier = Modifier.weight(1f),
                        ) {
                            BasicText(
                                text = if (uiState.isUploadingAvatar) "Uploading..." else "Upload Avatar",
                                style = typography.pixelTag.copy(color = PastoralColors.Ink),
                            )
                        }
                    }
                }
            }
        }

        if (uiState.isOwner && uiState.isEditing) {
            EditProfileCard(
                uiState = uiState,
                onDisplayNameChange = viewModel::updateEditDisplayName,
                onUsernameChange = viewModel::updateEditUsername,
                onBioChange = viewModel::updateEditBio,
                onWebsiteChange = viewModel::updateEditWebsite,
                onInstagramChange = viewModel::updateEditInstagram,
                onYoutubeChange = viewModel::updateEditYoutube,
                onTiktokChange = viewModel::updateEditTiktok,
                onSave = viewModel::saveProfileEdits,
                onCancel = viewModel::cancelEditing,
            )
        }

        if (publicProfile != null) {
            PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BasicText(
                        text = "TOP 3 FAVORITE RECIPES",
                        style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                    )
                    if (publicProfile.topRecipes.isEmpty()) {
                        BasicText(
                            text = if (uiState.isOwner) {
                                "Pin up to 3 published recipes below to feature them here."
                            } else {
                                "No pinned favorites yet."
                            },
                            style = typography.body.copy(color = PastoralColors.InkMuted),
                        )
                    } else {
                        publicProfile.topRecipes.forEach { recipe ->
                            ProfileRecipeRow(
                                recipe = recipe,
                                isOwner = uiState.isOwner,
                                isPinned = true,
                                onOpenRecipe = { onOpenRecipeDetail(recipe) },
                                onTogglePin = { viewModel.toggleTopPin(recipe.id) },
                            )
                        }
                    }
                }
            }

            PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BasicText(
                        text = "AUTHORED PUBLISHED RECIPES",
                        style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                    )
                    if (publicProfile.publishedRecipes.isEmpty()) {
                        BasicText(
                            text = "No published recipes yet.",
                            style = typography.body.copy(color = PastoralColors.InkMuted),
                        )
                    } else {
                        publicProfile.publishedRecipes.forEach { recipe ->
                            ProfileRecipeRow(
                                recipe = recipe,
                                isOwner = uiState.isOwner,
                                isPinned = recipe.id in pinnedIds,
                                onOpenRecipe = { onOpenRecipeDetail(recipe) },
                                onTogglePin = { viewModel.toggleTopPin(recipe.id) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SocialLinksRow(links: SocialLinks) {
    val typography = LocalPastoralTypography.current
    val items = listOfNotNull(
        links.website?.takeIf { it.isNotBlank() }?.let { "Web: $it" },
        links.instagram?.takeIf { it.isNotBlank() }?.let { "IG: $it" },
        links.youtube?.takeIf { it.isNotBlank() }?.let { "YT: $it" },
        links.tiktok?.takeIf { it.isNotBlank() }?.let { "TT: $it" },
    )
    if (items.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        items.forEach { line ->
            BasicText(
                text = line,
                style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun ProfileRecipeRow(
    recipe: Recipe,
    isOwner: Boolean,
    isPinned: Boolean,
    onOpenRecipe: () -> Unit,
    onTogglePin: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(PastoralColors.SandSlot, RoundedCornerShape(2.dp))
            .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
            .clickable(onClick = onOpenRecipe)
            .padding(10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            BasicText(
                text = recipe.title,
                style = typography.body.copy(
                    color = PastoralColors.Ink,
                    fontWeight = FontWeight.Bold,
                ),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (recipe.summary.isNotBlank()) {
                BasicText(
                    text = recipe.summary,
                    style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (isOwner) {
            Spacer(modifier = Modifier.width(8.dp))
            PixelKeycap(
                onClick = onTogglePin,
                containerColor = if (isPinned) PastoralColors.Honey else PastoralColors.ParchmentHi,
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
            ) {
                BasicText(
                    text = if (isPinned) "Unpin" else "Pin Top 3",
                    style = typography.pixelTag.copy(color = PastoralColors.Ink),
                )
            }
        }
    }
}

@Composable
private fun EditProfileCard(
    uiState: ProfileUiState,
    onDisplayNameChange: (String) -> Unit,
    onUsernameChange: (String) -> Unit,
    onBioChange: (String) -> Unit,
    onWebsiteChange: (String) -> Unit,
    onInstagramChange: (String) -> Unit,
    onYoutubeChange: (String) -> Unit,
    onTiktokChange: (String) -> Unit,
    onSave: () -> Unit,
    onCancel: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BasicText(
                text = "EDIT PROFILE",
                style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
            )
            PastoralTextField(
                value = uiState.editDisplayName,
                onValueChange = onDisplayNameChange,
                placeholder = "Display Name",
                singleLine = true,
            )
            PastoralTextField(
                value = uiState.editUsername,
                onValueChange = onUsernameChange,
                placeholder = "Handle (username)",
                singleLine = true,
            )
            PastoralTextField(
                value = uiState.editBio,
                onValueChange = onBioChange,
                placeholder = "Bio",
                singleLine = false,
            )
            PastoralTextField(
                value = uiState.editWebsite,
                onValueChange = onWebsiteChange,
                placeholder = "Website URL",
                singleLine = true,
            )
            PastoralTextField(
                value = uiState.editInstagram,
                onValueChange = onInstagramChange,
                placeholder = "Instagram handle",
                singleLine = true,
            )
            PastoralTextField(
                value = uiState.editYoutube,
                onValueChange = onYoutubeChange,
                placeholder = "YouTube channel",
                singleLine = true,
            )
            PastoralTextField(
                value = uiState.editTiktok,
                onValueChange = onTiktokChange,
                placeholder = "TikTok handle",
                singleLine = true,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                PixelKeycap(
                    onClick = onSave,
                    enabled = !uiState.isSaving,
                    containerColor = PastoralColors.Sage,
                    modifier = Modifier.weight(1f),
                ) {
                    BasicText(
                        text = if (uiState.isSaving) "Saving..." else "Save",
                        style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                    )
                }
                PixelKeycap(
                    onClick = onCancel,
                    containerColor = PastoralColors.ParchmentHi,
                    modifier = Modifier.weight(1f),
                ) {
                    BasicText(
                        text = "Cancel",
                        style = typography.pixelTag.copy(color = PastoralColors.Ink),
                    )
                }
            }
        }
    }
}
