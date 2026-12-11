package com.cookbook.app.cookbook.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cookbook.app.cookbook.domain.CookLog
import com.cookbook.app.cookbook.domain.CookbookSourceFilter
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.canPublishToCatalog
import com.cookbook.app.cooking.CookingModeStateHolder
import com.cookbook.app.cooking.CookingModeUiState
import com.cookbook.app.cooking.MAX_SERVINGS
import com.cookbook.app.cooking.MIN_SERVINGS
import com.cookbook.app.planner.ui.BannerNote
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.components.walnutPlaque
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

@Composable
fun CookbookScreen(
    stateHolder: CookbookStateHolder,
    cookingModeStateHolder: CookingModeStateHolder,
    authoringViewModel: RecipeAuthoringViewModel? = null,
    modifier: Modifier = Modifier,
) {
    val uiState by stateHolder.state.collectAsState()
    val cookingState by cookingModeStateHolder.state.collectAsState()
    val authoringState = authoringViewModel?.state?.collectAsState()?.value

    LaunchedEffect(Unit) {
        stateHolder.refresh()
    }

    LaunchedEffect(uiState.selectedRecipe) {
        uiState.selectedRecipe?.let { recipe ->
            cookingModeStateHolder.bindRecipe(recipe)
        }
    }

    if (authoringViewModel != null && authoringState != null && authoringState.isOpen) {
        RecipeAuthoringSheet(
            uiState = authoringState,
            viewModel = authoringViewModel,
            onCancel = { authoringViewModel.close() },
            onSaved = { saved ->
                authoringViewModel.close()
                stateHolder.onRecipeSaved(saved)
            },
            modifier = modifier,
        )
        return
    }

    val selected = uiState.selectedRecipe
    if (selected != null) {
        CookbookRecipeDetailView(
            recipe = selected,
            uiState = uiState,
            cookingState = cookingState,
            onBack = { stateHolder.clearSelection() },
            onToggleFavorite = { stateHolder.toggleFavorite(selected) },
            onChangeServings = { cookingModeStateHolder.setTargetServings(it) },
            onToggleIngredient = { cookingModeStateHolder.toggleIngredient(it) },
            onStartCooking = { cookingModeStateHolder.openCookingMode() },
            onEditRecipe = authoringViewModel?.let { vm -> { vm.startEdit(selected) } },
            onCreateVariation = authoringViewModel?.let { vm -> { vm.startVariation(selected) } },
            onTogglePublished = { stateHolder.setPublished(selected, !selected.isPublic) },
            onSaveNote = { text -> stateHolder.savePrivateNote(selected.id, text) },
            onClearNote = { stateHolder.deletePrivateNote(selected.id) },
            onAddCookLog = { note -> stateHolder.addCookLog(selected.id, note) },
            onDeleteCookLog = { logId -> stateHolder.deleteCookLog(selected.id, logId) },
            modifier = modifier,
        )
    } else {
        CookbookLibraryView(
            uiState = uiState,
            onRefresh = { stateHolder.refresh() },
            onCreateRecipe = authoringViewModel?.let { vm -> { vm.startCreate() } },
            onImportRecipe = authoringViewModel?.let { vm -> { vm.startImport() } },
            onSearchChange = { stateHolder.setSearchQuery(it) },
            onSelectSource = { stateHolder.setSourceFilter(it) },
            onToggleFavorites = { stateHolder.toggleFavoritesOnly() },
            onSelectRecipe = { stateHolder.selectRecipe(it.id) },
            onToggleFavorite = { stateHolder.toggleFavorite(it) },
            modifier = modifier,
        )
    }
}

@Composable
private fun CookbookLibraryView(
    uiState: CookbookUiState,
    onRefresh: () -> Unit,
    onCreateRecipe: (() -> Unit)?,
    onImportRecipe: (() -> Unit)?,
    onSearchChange: (String) -> Unit,
    onSelectSource: (CookbookSourceFilter) -> Unit,
    onToggleFavorites: () -> Unit,
    onSelectRecipe: (Recipe) -> Unit,
    onToggleFavorite: (Recipe) -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = LocalPastoralTypography.current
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
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                BasicText(text = "Cookbook", style = typography.displayTitle)
                BasicText(
                    text = "${uiState.counts.all} recipes · ${uiState.counts.favorites} favorites",
                    style = typography.bodyMuted,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (onImportRecipe != null) {
                    PixelKeycap(
                        onClick = onImportRecipe,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        BasicText(text = "Import", style = typography.displayLabel)
                    }
                }
                if (onCreateRecipe != null) {
                    PixelKeycap(
                        onClick = onCreateRecipe,
                        containerColor = PastoralColors.Sage,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        BasicText(
                            text = "+ New",
                            style = typography.displayLabel.copy(
                                color = PastoralColors.ParchmentHi,
                                fontWeight = FontWeight.Bold,
                            ),
                        )
                    }
                }
                PixelKeycap(
                    onClick = onRefresh,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    BasicText(
                        text = if (uiState.isRefreshing) "Syncing..." else "Sync",
                        style = typography.displayLabel,
                    )
                }
            }
        }

        if (uiState.isOffline) {
            BannerNote(
                text = "Offline mode — showing cached Cookbook recipes.",
                isError = false,
            )
        }
        uiState.errorMessage?.let { BannerNote(text = it, isError = true) }

        PastoralTextField(
            value = uiState.searchQuery,
            onValueChange = onSearchChange,
            placeholder = "Search recipes, cuisines, tags...",
            modifier = Modifier.fillMaxWidth(),
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CookbookSourceFilter.entries.forEach { filter ->
                val active = uiState.sourceFilter == filter
                PixelKeycap(
                    onClick = { onSelectSource(filter) },
                    containerColor = if (active) PastoralColors.Amber else PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                ) {
                    BasicText(
                        text = filter.label,
                        style = typography.displayLabel.copy(
                            fontWeight = if (active) FontWeight.Bold else FontWeight.SemiBold,
                        ),
                    )
                }
            }
            PixelKeycap(
                onClick = onToggleFavorites,
                containerColor = if (uiState.favoritesOnly) PastoralColors.Amber else PastoralColors.ParchmentHi,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
            ) {
                BasicText(
                    text = if (uiState.favoritesOnly) "★ Favorites" else "☆ Favorites",
                    style = typography.displayLabel.copy(
                        fontWeight = if (uiState.favoritesOnly) FontWeight.Bold else FontWeight.SemiBold,
                    ),
                )
            }
        }

        if (uiState.filteredRecipes.isEmpty()) {
            PastoralLedgerCard {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    BasicText(
                        text = if (uiState.allRecipes.isEmpty()) {
                            "Your Cookbook is empty."
                        } else {
                            "No recipes match your filters."
                        },
                        style = typography.displayLabel,
                    )
                    BasicText(
                        text = if (uiState.allRecipes.isEmpty()) {
                            "Save recipes from Catalog or create your own on CookBook, then tap Sync."
                        } else {
                            "Try clearing your search or switching filters."
                        },
                        style = typography.bodyMuted,
                    )
                }
            }
        } else {
            uiState.filteredRecipes.forEach { recipe ->
                CookbookRecipeCard(
                    recipe = recipe,
                    onClick = { onSelectRecipe(recipe) },
                    onToggleFavorite = { onToggleFavorite(recipe) },
                )
            }
        }
    }
}

@Composable
private fun CookbookRecipeCard(
    recipe: Recipe,
    onClick: () -> Unit,
    onToggleFavorite: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    PastoralLedgerCard(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    BasicText(
                        text = recipe.title,
                        style = typography.displayTitle,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val totalMin = (recipe.prepMinutes ?: 0) + (recipe.cookMinutes ?: 0)
                    val metaParts = buildList {
                        add(sourceLabel(recipe.source))
                        add("${recipe.servings} servings")
                        if (totalMin > 0) add("$totalMin min")
                    }
                    BasicText(
                        text = metaParts.joinToString(" · "),
                        style = typography.bodyMuted,
                    )
                }
                PixelKeycap(
                    onClick = onToggleFavorite,
                    containerColor = if (recipe.isFavorite) PastoralColors.Amber else PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(
                        text = if (recipe.isFavorite) "★" else "☆",
                        style = typography.displayLabel,
                    )
                }
            }
            if (recipe.summary.isNotBlank()) {
                BasicText(
                    text = recipe.summary,
                    style = typography.body,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun CookbookRecipeDetailView(
    recipe: Recipe,
    uiState: CookbookUiState,
    cookingState: CookingModeUiState,
    onBack: () -> Unit,
    onToggleFavorite: () -> Unit,
    onChangeServings: (Int) -> Unit,
    onToggleIngredient: (Int) -> Unit,
    onStartCooking: () -> Unit,
    onEditRecipe: (() -> Unit)?,
    onCreateVariation: (() -> Unit)?,
    onTogglePublished: () -> Unit,
    onSaveNote: (String) -> Unit,
    onClearNote: () -> Unit,
    onAddCookLog: (String?) -> Unit,
    onDeleteCookLog: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = LocalPastoralTypography.current
    var noteDraft by remember(recipe.id, uiState.selectedNote?.note) {
        mutableStateOf(uiState.selectedNote?.note ?: "")
    }
    var cookLogDraft by remember(recipe.id) { mutableStateOf("") }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PixelKeycap(
                onClick = onBack,
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
            ) {
                BasicText(text = "← Cookbook", style = typography.displayLabel)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PixelKeycap(
                    onClick = onToggleFavorite,
                    containerColor = if (recipe.isFavorite) PastoralColors.Amber else PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                ) {
                    BasicText(
                        text = if (recipe.isFavorite) "★ Favorited" else "☆ Favorite",
                        style = typography.displayLabel,
                    )
                }
                if (cookingState.canStartCooking) {
                    PixelKeycap(
                        onClick = onStartCooking,
                        containerColor = PastoralColors.Sage,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        BasicText(
                            text = "Start Cooking",
                            style = typography.displayLabel.copy(
                                color = PastoralColors.ParchmentHi,
                                fontWeight = FontWeight.Bold,
                            ),
                        )
                    }
                }
            }
        }

        if (uiState.isOffline) {
            BannerNote(
                text = "Offline — viewing cached recipe. Notes and Cook Logs require internet to edit.",
                isError = false,
            )
        }
        uiState.errorMessage?.let { BannerNote(text = it, isError = true) }
        uiState.statusMessage?.let { BannerNote(text = it, isError = false) }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .walnutPlaque()
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                ) {
                    BasicText(
                        text = sourceLabel(recipe.source).uppercase(),
                        style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                    )
                }
                BasicText(text = recipe.title, style = typography.displayTitle)
                if (recipe.summary.isNotBlank()) {
                    BasicText(text = recipe.summary, style = typography.body)
                }
                val timing = buildList {
                    recipe.prepMinutes?.let { add("Prep ${it}m") }
                    recipe.cookMinutes?.let { add("Cook ${it}m") }
                    if (recipe.cuisines.isNotEmpty()) add(recipe.cuisines.joinToString(", "))
                }.joinToString(" · ")
                if (timing.isNotBlank()) {
                    BasicText(text = timing, style = typography.bodyMuted)
                }
                recipe.adaptedFrom?.let { origin ->
                    BasicText(
                        text = "Variation · Adapted from ${origin.title}",
                        style = typography.bodyMuted.copy(fontWeight = FontWeight.Medium),
                    )
                }
                recipe.sourceUrl?.takeIf { it.isNotBlank() }?.let { url ->
                    BasicText(
                        text = "Source: $url",
                        style = typography.bodyMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (onEditRecipe != null) {
                        PixelKeycap(
                            onClick = onEditRecipe,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            BasicText(text = "Edit", style = typography.displayLabel)
                        }
                    }
                    if (onCreateVariation != null) {
                        PixelKeycap(
                            onClick = onCreateVariation,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            BasicText(text = "Adapt Variation", style = typography.displayLabel)
                        }
                    }
                    if (recipe.canPublishToCatalog()) {
                        PixelKeycap(
                            onClick = onTogglePublished,
                            containerColor = if (recipe.isPublic) PastoralColors.Amber else PastoralColors.Sage,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            BasicText(
                                text = if (recipe.isPublic) "Unpublish" else "Publish",
                                style = typography.displayLabel.copy(
                                    color = if (recipe.isPublic) PastoralColors.Ink else PastoralColors.ParchmentHi,
                                    fontWeight = FontWeight.Bold,
                                ),
                            )
                        }
                    }
                }
                if (!recipe.canPublishToCatalog()) {
                    BasicText(
                        text = "Imported and saved recipes stay private. Adapt as a Variation to publish.",
                        style = typography.bodyMuted,
                    )
                }
            }
        }

        // Ingredients + shared serving scale
        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicText(text = "Ingredients", style = typography.displayTitle)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        PixelKeycap(
                            onClick = {
                                if (cookingState.targetServings > MIN_SERVINGS) {
                                    onChangeServings(cookingState.targetServings - 1)
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(text = "−", style = typography.displayLabel)
                        }
                        BasicText(
                            text = "${cookingState.targetServings} srv",
                            style = typography.displayLabel,
                        )
                        PixelKeycap(
                            onClick = {
                                if (cookingState.targetServings < MAX_SERVINGS) {
                                    onChangeServings(cookingState.targetServings + 1)
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(text = "+", style = typography.displayLabel)
                        }
                    }
                }

                if (cookingState.scaledIngredients.isEmpty()) {
                    BasicText(text = "No ingredients listed.", style = typography.bodyMuted)
                } else {
                    cookingState.scaledIngredients.forEachIndexed { index, item ->
                        val checked = index in cookingState.checkedIngredientIndices
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 40.dp)
                                .background(
                                    color = if (checked) PastoralColors.Parchment else PastoralColors.ParchmentHi,
                                    shape = RoundedCornerShape(2.dp),
                                )
                                .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                                .clickable { onToggleIngredient(index) }
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            BasicText(
                                text = if (checked) "[x]" else "[ ]",
                                style = typography.displayLabel.copy(
                                    color = if (checked) PastoralColors.Sage else PastoralColors.Ink,
                                ),
                            )
                            val qty = listOf(item.formattedAmount, item.unit)
                                .filter { it.isNotBlank() }
                                .joinToString(" ")
                            val line = if (qty.isNotBlank()) "$qty ${item.name}" else item.name
                            BasicText(
                                text = line,
                                style = typography.body.copy(
                                    textDecoration = if (checked) TextDecoration.LineThrough else TextDecoration.None,
                                    color = if (checked) PastoralColors.InkMuted else PastoralColors.Ink,
                                ),
                            )
                        }
                    }
                }
            }
        }

        // Instructions
        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicText(text = "Instructions", style = typography.displayTitle)
                val steps = recipe.instructions.sortedBy { it.stepNumber }
                if (steps.isEmpty()) {
                    BasicText(
                        text = "No instructions provided for this recipe.",
                        style = typography.bodyMuted,
                    )
                } else {
                    steps.forEach { step ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            BasicText(
                                text = "${step.stepNumber}.",
                                style = typography.displayLabel.copy(color = PastoralColors.Amber),
                            )
                            BasicText(
                                text = step.text,
                                style = typography.body,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        }

        // Private Note
        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicText(text = "Private Note", style = typography.displayTitle)
                PastoralTextField(
                    value = noteDraft,
                    onValueChange = { noteDraft = it },
                    placeholder = "Add personal tweaks, substitutions, or reminders...",
                    singleLine = false,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 84.dp),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PixelKeycap(
                        onClick = { if (!uiState.isMutating) onSaveNote(noteDraft) },
                        containerColor = PastoralColors.Amber,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        BasicText(
                            text = if (uiState.isMutating) "Saving..." else "Save Note",
                            style = typography.displayLabel,
                        )
                    }
                    if (uiState.selectedNote != null || noteDraft.isNotBlank()) {
                        PixelKeycap(
                            onClick = {
                                if (!uiState.isMutating) {
                                    noteDraft = ""
                                    onClearNote()
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            BasicText(
                                text = "Clear",
                                style = typography.displayLabel.copy(color = PastoralColors.Crimson),
                            )
                        }
                    }
                }
            }
        }

        // Cook Logs
        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicText(
                    text = "Cook Logs (${uiState.selectedCookLogs.size})",
                    style = typography.displayTitle,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    PastoralTextField(
                        value = cookLogDraft,
                        onValueChange = { cookLogDraft = it },
                        placeholder = "Optional cook note...",
                        modifier = Modifier.weight(1f),
                    )
                    PixelKeycap(
                        onClick = {
                            if (!uiState.isMutating) {
                                val note = cookLogDraft.trim().ifEmpty { null }
                                cookLogDraft = ""
                                onAddCookLog(note)
                            }
                        },
                        containerColor = PastoralColors.Sage,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    ) {
                        BasicText(
                            text = "Log Cook",
                            style = typography.displayLabel.copy(color = PastoralColors.ParchmentHi),
                        )
                    }
                }
                if (uiState.selectedCookLogs.isEmpty()) {
                    BasicText(
                        text = "No cook logs recorded yet.",
                        style = typography.bodyMuted,
                    )
                } else {
                    uiState.selectedCookLogs.forEach { log ->
                        CookLogRow(
                            log = log,
                            onDelete = { if (!uiState.isMutating) onDeleteCookLog(log.id) },
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
    }
}

@Composable
private fun CookLogRow(
    log: CookLog,
    onDelete: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(PastoralColors.ParchmentHi, RoundedCornerShape(2.dp))
            .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            BasicText(
                text = log.cookedAt.take(10),
                style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
            )
            if (log.note.isNotBlank()) {
                BasicText(text = log.note, style = typography.body)
            }
        }
        PixelKeycap(
            onClick = onDelete,
            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
        ) {
            BasicText(
                text = "Delete",
                style = typography.displayLabel.copy(color = PastoralColors.Crimson),
            )
        }
    }
}

private fun sourceLabel(source: String): String = when (source) {
    "saved_copy" -> "Saved"
    "custom" -> "Custom"
    "ai" -> "AI Chef"
    "imported" -> "Imported"
    else -> source
}
