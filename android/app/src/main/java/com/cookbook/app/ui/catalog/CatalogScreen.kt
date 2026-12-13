package com.cookbook.app.ui.catalog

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.domain.scaling.CulinaryScaling
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.SectionPixelIcon
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.components.walnutPlaque
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

@Composable
fun CatalogScreen(
    viewModel: CatalogViewModel,
    isSignedIn: Boolean,
    onSignInClick: () -> Unit,
    onOpenCookbook: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) {
        viewModel.ensureLoaded()
    }

    val selected = uiState.selectedRecipe
    if (selected != null || uiState.isLoadingDetail || uiState.detailError != null) {
        CatalogRecipeDetailView(
            recipe = selected,
            isLoadingDetail = uiState.isLoadingDetail,
            detailError = uiState.detailError,
            targetServings = uiState.targetServings,
            isSignedIn = isSignedIn,
            isSaving = uiState.isSavingToCookbook,
            saveSuccessMessage = uiState.saveSuccessMessage,
            saveErrorMessage = uiState.saveErrorMessage,
            onBack = { viewModel.closeRecipeDetail() },
            onChangeServings = { viewModel.setTargetServings(it) },
            onSaveToCookbook = { viewModel.saveSelectedToCookbook() },
            onSignInClick = onSignInClick,
            onOpenCookbook = onOpenCookbook,
            modifier = modifier,
        )
        return
    }

    CatalogBrowseView(
        uiState = uiState,
        onQueryChange = { viewModel.onQueryChange(it) },
        onSubmitSearch = { viewModel.submitSearch() },
        onToggleMealSlot = { viewModel.toggleMealSlot(it) },
        onToggleDiet = { viewModel.toggleDiet(it) },
        onToggleCuisine = { viewModel.toggleCuisine(it) },
        onClearFilters = { viewModel.clearFilters() },
        onRefresh = { viewModel.refresh() },
        onLoadNextPage = { viewModel.loadNextPage() },
        onSelectRecipe = { viewModel.openRecipe(it) },
        modifier = modifier,
    )
}

@Composable
private fun CatalogBrowseView(
    uiState: CatalogUiState,
    onQueryChange: (String) -> Unit,
    onSubmitSearch: () -> Unit,
    onToggleMealSlot: (MealSlot) -> Unit,
    onToggleDiet: (String) -> Unit,
    onToggleCuisine: (String) -> Unit,
    onClearFilters: () -> Unit,
    onRefresh: () -> Unit,
    onLoadNextPage: () -> Unit,
    onSelectRecipe: (Recipe) -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = LocalPastoralTypography.current
    val mealSlots = uiState.facets.mealSlots.ifEmpty { MealSlot.entries }
    val diets = uiState.facets.diets
    val cuisines = uiState.facets.cuisines

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "catalog_header", contentType = "header") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .scrollRibbon()
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                SectionPixelIcon(destination = CookBookDestination.Catalog, sizeDp = 24.dp)
                Column(modifier = Modifier.weight(1f)) {
                    BasicText(text = "Catalog", style = typography.displayTitle)
                    BasicText(
                        text = if (uiState.totalCount > 0) {
                            "${uiState.totalCount} Published Recipes"
                        } else {
                            "Curated & community Published Recipes"
                        },
                        style = typography.bodyMuted,
                    )
                }
                PixelKeycap(
                    onClick = onRefresh,
                    enabled = !uiState.isLoading,
                    containerColor = PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(
                        text = if (uiState.isLoading) "..." else "Refresh",
                        style = typography.pixelTag,
                    )
                }
            }
        }

        item(key = "catalog_search", contentType = "search") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                PastoralTextField(
                    value = uiState.query,
                    onValueChange = onQueryChange,
                    placeholder = "Search recipes, ingredients, cuisines...",
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    modifier = Modifier.weight(1f),
                )
                PixelKeycap(
                    onClick = onSubmitSearch,
                    containerColor = PastoralColors.Amber,
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
                ) {
                    BasicText(
                        text = "Search",
                        style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    )
                }
            }
        }

        item(key = "catalog_filters", contentType = "filters") {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    mealSlots.forEach { slot ->
                        FilterChip(
                            label = slot.label,
                            selected = slot in uiState.selectedMealSlots,
                            onClick = { onToggleMealSlot(slot) },
                        )
                    }
                    if (uiState.hasActiveFilters) {
                        FilterChip(
                            label = "Clear all",
                            selected = false,
                            onClick = onClearFilters,
                            isClear = true,
                        )
                    }
                }

                if (diets.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        diets.forEach { diet ->
                            FilterChip(
                                label = diet,
                                selected = diet in uiState.selectedDiets,
                                onClick = { onToggleDiet(diet) },
                            )
                        }
                    }
                }

                if (cuisines.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        cuisines.forEach { cuisine ->
                            FilterChip(
                                label = cuisine,
                                selected = cuisine in uiState.selectedCuisines,
                                onClick = { onToggleCuisine(cuisine) },
                            )
                        }
                    }
                }
            }
        }

        if (uiState.errorMessage != null) {
            item(key = "catalog_error", contentType = "error") {
                PastoralLedgerCard(backgroundColor = PastoralColors.Honey) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        BasicText(
                            text = uiState.errorMessage,
                            style = typography.body.copy(color = PastoralColors.Crimson),
                            modifier = Modifier.weight(1f),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        PixelKeycap(
                            onClick = onRefresh,
                            containerColor = PastoralColors.ParchmentHi,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(text = "Retry", style = typography.pixelTag)
                        }
                    }
                }
            }
        }

        if (uiState.isLoading && uiState.items.isEmpty()) {
            item(key = "catalog_loading", contentType = "loading") {
                PastoralLedgerCard {
                    BasicText(
                        text = "Loading Published Recipes...",
                        style = typography.bodyMuted,
                    )
                }
            }
        } else if (!uiState.isLoading && uiState.items.isEmpty()) {
            item(key = "catalog_empty", contentType = "empty") {
                PastoralLedgerCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        BasicText(
                            text = "No matching recipes found.",
                            style = typography.displayLabel,
                        )
                        if (uiState.hasActiveFilters) {
                            PixelKeycap(
                                onClick = onClearFilters,
                                containerColor = PastoralColors.Amber,
                            ) {
                                BasicText(
                                    text = "Reset filters",
                                    style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                                )
                            }
                        }
                    }
                }
            }
        } else {
            items(
                items = uiState.items,
                key = { it.id },
                contentType = { "catalog_recipe_card" },
            ) { recipe ->
                CatalogRecipeCard(
                    recipe = recipe,
                    onClick = { onSelectRecipe(recipe) },
                )
            }

            if (uiState.canLoadMore || uiState.isLoadingMore) {
                item(key = "catalog_pagination_footer", contentType = "pagination") {
                    LaunchedEffect(uiState.page, uiState.items.size) {
                        if (uiState.canLoadMore) {
                            onLoadNextPage()
                        }
                    }
                    PastoralLedgerCard(backgroundColor = PastoralColors.Honey) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            BasicText(
                                text = if (uiState.isLoadingMore) {
                                    "Loading more recipes..."
                                } else {
                                    "Page ${uiState.page} of ${uiState.totalPages}"
                                },
                                style = typography.pixelTag,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilterChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    isClear: Boolean = false,
) {
    val typography = LocalPastoralTypography.current
    PixelKeycap(
        onClick = onClick,
        containerColor = when {
            isClear -> PastoralColors.Honey
            selected -> PastoralColors.Amber
            else -> PastoralColors.ParchmentHi
        },
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
    ) {
        BasicText(
            text = label,
            style = typography.pixelTag.copy(
                color = if (isClear) PastoralColors.Crimson else PastoralColors.Ink,
            ),
        )
    }
}

@Composable
private fun CatalogRecipeCard(
    recipe: Recipe,
    onClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    val shape = RoundedCornerShape(2.dp)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(PastoralColors.ParchmentHi, shape)
            .border(2.dp, PastoralColors.Bark, shape)
            .clickable(onClick = onClick),
    ) {
        if (!recipe.imageUrl.isNullOrBlank()) {
            AsyncImage(
                model = recipe.imageUrl,
                contentDescription = recipe.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(160.dp)
                    .clip(shape),
            )
        }

        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                BasicText(
                    text = recipe.title,
                    style = typography.displayTitle,
                    modifier = Modifier.weight(1f),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(modifier = Modifier.width(8.dp))
                Box(
                    modifier = Modifier
                        .walnutPlaque()
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                ) {
                    BasicText(
                        text = "${recipe.servings} SRV",
                        style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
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

            val attribution = recipe.authorName
                ?: recipe.authorUsername?.let { "@$it" }
            if (!attribution.isNullOrBlank() || recipe.adaptedFrom != null) {
                val attributionText = buildString {
                    if (!attribution.isNullOrBlank()) append("By $attribution")
                    if (recipe.adaptedFrom != null) {
                        if (isNotEmpty()) append(" • ")
                        append("Adapted from ${recipe.adaptedFrom.title}")
                    }
                }
                BasicText(
                    text = attributionText,
                    style = typography.bodyMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            val tags = (recipe.mealSlots.map { it.label } + recipe.dietTags + recipe.cuisines).distinct().take(4)
            if (tags.isNotEmpty()) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                ) {
                    tags.forEach { tag ->
                        Box(
                            modifier = Modifier
                                .background(PastoralColors.Honey, RoundedCornerShape(2.dp))
                                .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                                .padding(horizontal = 8.dp, vertical = 3.dp),
                        ) {
                            BasicText(text = tag, style = typography.pixelTag)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CatalogRecipeDetailView(
    recipe: Recipe?,
    isLoadingDetail: Boolean,
    detailError: String?,
    targetServings: Int,
    isSignedIn: Boolean,
    isSaving: Boolean,
    saveSuccessMessage: String?,
    saveErrorMessage: String?,
    onBack: () -> Unit,
    onChangeServings: (Int) -> Unit,
    onSaveToCookbook: () -> Unit,
    onSignInClick: () -> Unit,
    onOpenCookbook: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = LocalPastoralTypography.current

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            PixelKeycap(
                onClick = onBack,
                containerColor = PastoralColors.ParchmentHi,
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
            ) {
                BasicText(text = "‹ Back to Catalog", style = typography.displayLabel)
            }
        }

        if (isLoadingDetail && recipe == null) {
            PastoralLedgerCard {
                BasicText(
                    text = "Opening recipe...",
                    style = typography.displayLabel,
                )
            }
            return
        }

        if (detailError != null && recipe == null) {
            PastoralLedgerCard(backgroundColor = PastoralColors.Honey) {
                BasicText(
                    text = detailError,
                    style = typography.body.copy(color = PastoralColors.Crimson),
                )
            }
            return
        }

        if (recipe == null) return

        if (!recipe.imageUrl.isNullOrBlank()) {
            AsyncImage(
                model = recipe.imageUrl,
                contentDescription = recipe.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(210.dp)
                    .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                    .clip(RoundedCornerShape(2.dp)),
            )
        }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicText(text = recipe.title, style = typography.displayTitle)
                if (recipe.summary.isNotBlank()) {
                    BasicText(text = recipe.summary, style = typography.body)
                }

                val authorText = recipe.authorName
                    ?: recipe.authorUsername?.let { "@$it" }
                if (!authorText.isNullOrBlank()) {
                    BasicText(
                        text = "Published by $authorText",
                        style = typography.bodyMuted,
                    )
                }
                if (recipe.adaptedFrom != null) {
                    Box(
                        modifier = Modifier
                            .walnutPlaque()
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        BasicText(
                            text = "ADAPTED FROM ${recipe.adaptedFrom.title.uppercase()}",
                            style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                        )
                    }
                }

                val timing = buildList {
                    recipe.prepMinutes?.let { add("Prep ${it}m") }
                    recipe.cookMinutes?.let { add("Cook ${it}m") }
                    if (recipe.cuisines.isNotEmpty()) add(recipe.cuisines.joinToString(", "))
                }.joinToString(" • ")
                if (timing.isNotBlank()) {
                    BasicText(text = timing, style = typography.pixelTag.copy(color = PastoralColors.Primary))
                }
            }
        }

        // Save to Cookbook snapshot action
        PastoralLedgerCard(backgroundColor = PastoralColors.Honey) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                BasicText(
                    text = "Save an independent snapshot copy to your Cookbook with source attribution.",
                    style = typography.body,
                )
                if (isSignedIn) {
                    PixelKeycap(
                        onClick = onSaveToCookbook,
                        enabled = !isSaving,
                        containerColor = PastoralColors.Amber,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        BasicText(
                            text = if (isSaving) "Saving snapshot..." else "Save to Cookbook",
                            style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                        )
                    }
                } else {
                    PixelKeycap(
                        onClick = onSignInClick,
                        containerColor = PastoralColors.Amber,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        BasicText(
                            text = "Sign in to Save to Cookbook",
                            style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                        )
                    }
                }

                if (saveSuccessMessage != null) {
                    BasicText(
                        text = saveSuccessMessage,
                        style = typography.body.copy(color = PastoralColors.SageDeep, fontWeight = FontWeight.SemiBold),
                    )
                    PixelKeycap(
                        onClick = onOpenCookbook,
                        containerColor = PastoralColors.ParchmentHi,
                    ) {
                        BasicText(text = "Open Cookbook", style = typography.displayLabel)
                    }
                }
                if (saveErrorMessage != null) {
                    BasicText(
                        text = saveErrorMessage,
                        style = typography.body.copy(color = PastoralColors.Crimson),
                    )
                }
            }
        }

        // Serving scaler & scaled ingredients
        val scaledIngredients = CulinaryScaling.scaleIngredients(
            ingredients = recipe.ingredients,
            baseServings = recipe.servings,
            targetServings = targetServings,
        )

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        BasicText(text = "Ingredients", style = typography.displayTitle)
                        BasicText(
                            text = "Scaled for $targetServings servings (base ${recipe.servings})",
                            style = typography.bodyMuted,
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        PixelKeycap(
                            onClick = { onChangeServings(targetServings - 1) },
                            enabled = targetServings > CulinaryScaling.MIN_SERVINGS,
                            containerColor = PastoralColors.ParchmentHi,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(text = "-", style = typography.displayLabel)
                        }
                        BasicText(
                            text = "$targetServings",
                            style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                        )
                        PixelKeycap(
                            onClick = { onChangeServings(targetServings + 1) },
                            enabled = targetServings < CulinaryScaling.MAX_SERVINGS,
                            containerColor = PastoralColors.ParchmentHi,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(text = "+", style = typography.displayLabel)
                        }
                    }
                }

                if (scaledIngredients.isEmpty()) {
                    BasicText(text = "No ingredients listed.", style = typography.bodyMuted)
                } else {
                    scaledIngredients.forEach { item ->
                        val qtyUnit = listOf(item.formattedAmount, item.unit)
                            .filter { it.isNotBlank() }
                            .joinToString(" ")
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(PastoralColors.Parchment, RoundedCornerShape(2.dp))
                                .border(1.dp, PastoralColors.SandDeep, RoundedCornerShape(2.dp))
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            BasicText(
                                text = item.name,
                                style = typography.body.copy(fontWeight = FontWeight.SemiBold),
                                modifier = Modifier.weight(1f),
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            BasicText(
                                text = qtyUnit,
                                style = typography.pixelTag.copy(color = PastoralColors.Primary),
                            )
                        }
                    }
                }
            }
        }

        // Instructions
        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                BasicText(text = "Instructions", style = typography.displayTitle)
                if (recipe.instructions.isEmpty()) {
                    BasicText(text = "No instructions listed.", style = typography.bodyMuted)
                } else {
                    recipe.instructions.sortedBy { it.stepNumber }.forEach { step ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .walnutPlaque(),
                                contentAlignment = Alignment.Center,
                            ) {
                                BasicText(
                                    text = "${step.stepNumber}",
                                    style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                                )
                            }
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

        // Nutrition per serving
        recipe.nutritionPerServing?.let { nutrition ->
            PastoralLedgerCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BasicText(text = "Nutrition per Serving", style = typography.displayTitle)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        NutritionBadge("Cal", "${nutrition.calories.toInt()}")
                        NutritionBadge("Protein", "${nutrition.proteinG.toInt()}g")
                        NutritionBadge("Carbs", "${nutrition.carbsG.toInt()}g")
                        NutritionBadge("Fat", "${nutrition.fatG.toInt()}g")
                    }
                }
            }
        }
    }
}

@Composable
private fun NutritionBadge(label: String, value: String) {
    val typography = LocalPastoralTypography.current
    Column(
        modifier = Modifier
            .background(PastoralColors.Honey, RoundedCornerShape(2.dp))
            .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
            .padding(horizontal = 10.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        BasicText(text = value, style = typography.displayLabel.copy(fontWeight = FontWeight.Bold))
        BasicText(text = label, style = typography.pixelTag)
    }
}
