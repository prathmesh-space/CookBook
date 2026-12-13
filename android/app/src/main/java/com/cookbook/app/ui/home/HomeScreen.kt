package com.cookbook.app.ui.home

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
import androidx.compose.foundation.lazy.LazyRow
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.cookbook.app.domain.model.PlannedMeal
import com.cookbook.app.domain.model.Recipe
import com.cookbook.app.domain.scaling.CulinaryScaling
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.SectionPixelIcon
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.components.walnutPlaque
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

@Composable
fun HomeScreen(
    viewModel: HomeViewModel,
    isSignedIn: Boolean,
    displayName: String?,
    onNavigate: (CookBookDestination) -> Unit,
    onOpenCatalogRecipe: (Recipe) -> Unit,
    modifier: Modifier = Modifier,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(isSignedIn) {
        viewModel.load(isSignedIn = isSignedIn)
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item(key = "hero", contentType = "hero") {
            HomeHeroCard(
                isSignedIn = isSignedIn,
                displayName = displayName,
                localDate = uiState.localDate,
                isLoading = uiState.isLoading,
                onRefresh = { viewModel.load(isSignedIn = isSignedIn) },
                onBrowseCatalog = { onNavigate(CookBookDestination.Catalog) },
                onSignIn = { onNavigate(CookBookDestination.Login) },
            )
        }

        if (uiState.errorMessage != null) {
            item(key = "error", contentType = "banner") {
                HomeErrorBanner(
                    message = uiState.errorMessage.orEmpty(),
                    onRetry = { viewModel.load(isSignedIn = isSignedIn) },
                )
            }
        }

        item(key = "quick_actions", contentType = "quick_actions") {
            QuickActionsSection(
                isSignedIn = isSignedIn,
                onNavigate = onNavigate,
            )
        }

        item(key = "today_meals_header", contentType = "section_header") {
            SectionHeaderRow(
                title = "Today's Meals",
                subtitle = uiState.localDate,
                actionLabel = if (isSignedIn) "Planner" else null,
                onAction = { onNavigate(CookBookDestination.Planner) },
            )
        }

        if (!isSignedIn) {
            item(key = "guest_meals_prompt", contentType = "guest_prompt") {
                PastoralLedgerCard {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        BasicText(
                            text = "Sign in to see today's scheduled Meals, open your Cookbook, and sync your Grocery List.",
                            style = LocalPastoralTypography.current.body,
                        )
                        PixelKeycap(
                            onClick = { onNavigate(CookBookDestination.Login) },
                            containerColor = PastoralColors.Amber,
                        ) {
                            BasicText(
                                text = "Sign in to My Kitchen",
                                style = LocalPastoralTypography.current.displayLabel.copy(
                                    fontWeight = FontWeight.Bold,
                                ),
                            )
                        }
                    }
                }
            }
        } else if (uiState.isLoading && uiState.todayMeals.isEmpty()) {
            item(key = "meals_loading", contentType = "loading") {
                PastoralLedgerCard {
                    BasicText(
                        text = "Checking today's meal ledger...",
                        style = LocalPastoralTypography.current.bodyMuted,
                    )
                }
            }
        } else if (uiState.todayMeals.isEmpty()) {
            item(key = "meals_empty", contentType = "empty") {
                PastoralLedgerCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        BasicText(
                            text = "No Meals scheduled for today.",
                            style = LocalPastoralTypography.current.displayLabel,
                        )
                        BasicText(
                            text = "Plan Breakfast, Lunch, Dinner, or Snacks in the Meal Planner.",
                            style = LocalPastoralTypography.current.bodyMuted,
                        )
                        PixelKeycap(
                            onClick = { onNavigate(CookBookDestination.Planner) },
                            containerColor = PastoralColors.Amber,
                        ) {
                            BasicText(
                                text = "Open Meal Planner",
                                style = LocalPastoralTypography.current.displayLabel.copy(
                                    fontWeight = FontWeight.Bold,
                                ),
                            )
                        }
                    }
                }
            }
        } else {
            items(
                items = uiState.todayMeals,
                key = { "meal_${it.id}" },
                contentType = { "today_meal" },
            ) { meal ->
                TodayMealCard(
                    meal = meal,
                    onClick = { onOpenCatalogRecipe(meal.recipe) },
                )
            }
        }

        item(key = "discovery_header", contentType = "section_header") {
            SectionHeaderRow(
                title = "Fresh in Catalog",
                subtitle = "Published Recipes",
                actionLabel = "See all",
                onAction = { onNavigate(CookBookDestination.Catalog) },
            )
        }

        if (uiState.isLoading && uiState.catalogPicks.isEmpty()) {
            item(key = "catalog_loading", contentType = "loading") {
                PastoralLedgerCard {
                    BasicText(
                        text = "Gathering curated and community recipes...",
                        style = LocalPastoralTypography.current.bodyMuted,
                    )
                }
            }
        } else if (uiState.catalogPicks.isEmpty()) {
            item(key = "catalog_empty", contentType = "empty") {
                PastoralLedgerCard {
                    BasicText(
                        text = "No catalog picks available right now.",
                        style = LocalPastoralTypography.current.bodyMuted,
                    )
                }
            }
        } else {
            item(key = "catalog_picks_row", contentType = "discovery_row") {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    items(
                        items = uiState.catalogPicks,
                        key = { "pick_${it.id}" },
                        contentType = { "catalog_pick" },
                    ) { recipe ->
                        CatalogPickCard(
                            recipe = recipe,
                            onClick = { onOpenCatalogRecipe(recipe) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeHeroCard(
    isSignedIn: Boolean,
    displayName: String?,
    localDate: String,
    isLoading: Boolean,
    onRefresh: () -> Unit,
    onBrowseCatalog: () -> Unit,
    onSignIn: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .scrollRibbon()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.weight(1f),
            ) {
                SectionPixelIcon(destination = CookBookDestination.Home, sizeDp = 24.dp)
                Column {
                    BasicText(
                        text = if (isSignedIn && !displayName.isNullOrBlank()) {
                            "Welcome back, $displayName"
                        } else {
                            "CookBook Kitchen"
                        },
                        style = typography.displayTitle,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    BasicText(
                        text = "Kitchen Ledger • $localDate",
                        style = typography.bodyMuted,
                    )
                }
            }
            PixelKeycap(
                onClick = onRefresh,
                enabled = !isLoading,
                containerColor = PastoralColors.ParchmentHi,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            ) {
                BasicText(
                    text = if (isLoading) "..." else "Refresh",
                    style = typography.pixelTag,
                )
            }
        }

        BasicText(
            text = "Browse Published Recipes, scale ingredients with kitchen fractions, and save independent snapshot copies to your Cookbook.",
            style = typography.body,
        )

        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PixelKeycap(
                onClick = onBrowseCatalog,
                containerColor = PastoralColors.Amber,
            ) {
                BasicText(
                    text = "Browse Catalog",
                    style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                )
            }
            if (!isSignedIn) {
                PixelKeycap(
                    onClick = onSignIn,
                    containerColor = PastoralColors.ParchmentHi,
                ) {
                    BasicText(
                        text = "Sign in",
                        style = typography.displayLabel,
                    )
                }
            }
        }
    }
}

@Composable
private fun QuickActionsSection(
    isSignedIn: Boolean,
    onNavigate: (CookBookDestination) -> Unit,
) {
    val typography = LocalPastoralTypography.current
    val destinations = listOf(
        CookBookDestination.Catalog,
        CookBookDestination.Cookbook,
        CookBookDestination.Planner,
        CookBookDestination.GroceryList,
    )

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        BasicText(
            text = "Quick Actions",
            style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            destinations.forEach { dest ->
                PixelKeycap(
                    onClick = { onNavigate(dest) },
                    containerColor = if (dest.requiresAuth && !isSignedIn) {
                        PastoralColors.Honey
                    } else {
                        PastoralColors.ParchmentHi
                    },
                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        SectionPixelIcon(destination = dest, sizeDp = 18.dp)
                        BasicText(
                            text = dest.shortLabel,
                            style = typography.navLabel,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionHeaderRow(
    title: String,
    subtitle: String,
    actionLabel: String?,
    onAction: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column {
            BasicText(text = title, style = typography.displayTitle)
            BasicText(text = subtitle, style = typography.bodyMuted)
        }
        if (actionLabel != null) {
            PixelKeycap(
                onClick = onAction,
                containerColor = PastoralColors.ParchmentHi,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            ) {
                BasicText(text = actionLabel, style = typography.pixelTag)
            }
        }
    }
}

@Composable
private fun TodayMealCard(
    meal: PlannedMeal,
    onClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    val scaledServings = CulinaryScaling.formatScaledAmount(
        meal.recipe.servings * meal.servingsMultiplier,
    )

    PastoralLedgerCard(
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .walnutPlaque()
                    .padding(horizontal = 8.dp, vertical = 6.dp),
            ) {
                BasicText(
                    text = meal.mealSlot.label.uppercase(),
                    style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                BasicText(
                    text = meal.recipe.title,
                    style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                BasicText(
                    text = "$scaledServings servings",
                    style = typography.bodyMuted,
                )
            }
            BasicText(
                text = "View ›",
                style = typography.pixelTag.copy(color = PastoralColors.Primary),
            )
        }
    }
}

@Composable
private fun CatalogPickCard(
    recipe: Recipe,
    onClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    val shape = RoundedCornerShape(2.dp)

    Column(
        modifier = Modifier
            .width(220.dp)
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
                    .height(120.dp)
                    .clip(shape),
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(92.dp)
                    .background(PastoralColors.Honey),
                contentAlignment = Alignment.Center,
            ) {
                SectionPixelIcon(destination = CookBookDestination.Catalog, sizeDp = 28.dp)
            }
        }

        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            BasicText(
                text = recipe.title,
                style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (recipe.summary.isNotBlank()) {
                BasicText(
                    text = recipe.summary,
                    style = typography.bodyMuted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            val totalMinutes = (recipe.prepMinutes ?: 0) + (recipe.cookMinutes ?: 0)
            val meta = buildList {
                if (totalMinutes > 0) add("${totalMinutes}m")
                add("${recipe.servings} srv")
                recipe.cuisines.firstOrNull()?.let { add(it) }
            }.joinToString(" • ")
            BasicText(
                text = meta,
                style = typography.pixelTag.copy(color = PastoralColors.Primary),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun HomeErrorBanner(
    message: String,
    onRetry: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    PastoralLedgerCard(backgroundColor = PastoralColors.Honey) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            BasicText(
                text = message,
                style = typography.body.copy(color = PastoralColors.Crimson),
                modifier = Modifier.weight(1f),
            )
            Spacer(modifier = Modifier.width(8.dp))
            PixelKeycap(
                onClick = onRetry,
                containerColor = PastoralColors.ParchmentHi,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            ) {
                BasicText(text = "Retry", style = typography.pixelTag)
            }
        }
    }
}
