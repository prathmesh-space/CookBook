package com.cookbook.app.ui.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.cookbook.app.aichef.ui.AiChefScreen
import com.cookbook.app.aichef.ui.AiChefViewModel
import com.cookbook.app.auth.AuthSession
import com.cookbook.app.auth.AuthUiState
import com.cookbook.app.cookbook.ui.CookbookScreen
import com.cookbook.app.cookbook.ui.CookbookStateHolder
import com.cookbook.app.cookbook.ui.RecipeAuthoringViewModel
import com.cookbook.app.cooking.CookingModeStateHolder
import com.cookbook.app.cooking.ui.CookingModeOverlay
import com.cookbook.app.feed.ui.FeedScreen
import com.cookbook.app.feed.ui.FeedViewModel
import com.cookbook.app.grocery.ui.GroceryScreen
import com.cookbook.app.grocery.ui.GroceryViewModel
import com.cookbook.app.health.ui.HealthScreen
import com.cookbook.app.health.ui.HealthViewModel
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.navigation.CookBookNavState
import com.cookbook.app.planner.ui.PlannerScreen
import com.cookbook.app.planner.ui.PlannerViewModel
import com.cookbook.app.profile.ui.ProfileScreen
import com.cookbook.app.profile.ui.ProfileViewModel
import com.cookbook.app.ui.auth.AuthScreen
import com.cookbook.app.ui.catalog.CatalogScreen
import com.cookbook.app.ui.catalog.CatalogViewModel
import com.cookbook.app.ui.home.HomeScreen
import com.cookbook.app.ui.home.HomeViewModel
import com.cookbook.app.ui.components.CookBookPotIcon
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.SectionPixelIcon
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.components.walnutPlaque
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

@Composable
fun CookBookShell(
    authState: AuthUiState,
    navState: CookBookNavState,
    onNavigate: (CookBookDestination) -> Unit,
    onToggleMoreSheet: () -> Unit,
    onCloseMoreSheet: () -> Unit,
    onSignInWithEmail: (String, String) -> Unit,
    onSignUpWithEmail: (String, String, String?) -> Unit,
    onContinueWithGoogle: () -> Unit,
    onSignOut: () -> Unit,
    plannerViewModel: PlannerViewModel? = null,
    healthViewModel: HealthViewModel? = null,
    groceryViewModel: GroceryViewModel? = null,
    cookbookStateHolder: CookbookStateHolder? = null,
    recipeAuthoringViewModel: RecipeAuthoringViewModel? = null,
    cookingModeStateHolder: CookingModeStateHolder? = null,
    homeViewModel: HomeViewModel? = null,
    catalogViewModel: CatalogViewModel? = null,
    aiChefViewModel: AiChefViewModel? = null,
    feedViewModel: FeedViewModel? = null,
    profileViewModel: ProfileViewModel? = null,
    activeProfileUsername: String? = null,
    onOpenPublicProfile: (String) -> Unit = {},
) {
    val session = (authState as? AuthUiState.SignedIn)?.session

    Box(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(PastoralColors.Parchment),
        ) {
        OakTopHeader(
            session = session,
            moreSheetOpen = navState.moreSheetOpen,
            onBrandClick = { onNavigate(CookBookDestination.Home) },
            onAvatarClick = {
                if (session != null) {
                    onNavigate(CookBookDestination.Profile)
                } else {
                    onNavigate(CookBookDestination.Login)
                }
            },
            onMenuClick = onToggleMoreSheet,
        )

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            when {
                authState is AuthUiState.Loading -> {
                    LoadingLedgerView()
                }
                navState.currentDestination == CookBookDestination.Login -> {
                    AuthScreen(
                        authState = authState,
                        onSignInWithEmail = onSignInWithEmail,
                        onSignUpWithEmail = onSignUpWithEmail,
                        onContinueWithGoogle = onContinueWithGoogle,
                    )
                }
                navState.currentDestination == CookBookDestination.Home && homeViewModel != null -> {
                    HomeScreen(
                        viewModel = homeViewModel,
                        isSignedIn = session != null,
                        displayName = session?.displayName,
                        onNavigate = onNavigate,
                        onOpenCatalogRecipe = { recipe ->
                            catalogViewModel?.openRecipe(recipe)
                            onNavigate(CookBookDestination.Catalog)
                        },
                    )
                }
                navState.currentDestination == CookBookDestination.Catalog && catalogViewModel != null -> {
                    CatalogScreen(
                        viewModel = catalogViewModel,
                        isSignedIn = session != null,
                        onSignInClick = { onNavigate(CookBookDestination.Login) },
                        onOpenCookbook = { onNavigate(CookBookDestination.Cookbook) },
                    )
                }
                navState.currentDestination == CookBookDestination.Planner && plannerViewModel != null -> {
                    PlannerScreen(viewModel = plannerViewModel)
                }
                navState.currentDestination == CookBookDestination.Health && healthViewModel != null -> {
                    HealthScreen(viewModel = healthViewModel)
                }
                navState.currentDestination == CookBookDestination.GroceryList && groceryViewModel != null -> {
                    GroceryScreen(viewModel = groceryViewModel)
                }
                navState.currentDestination == CookBookDestination.Cookbook &&
                    cookbookStateHolder != null &&
                    cookingModeStateHolder != null -> {
                    CookbookScreen(
                        stateHolder = cookbookStateHolder,
                        cookingModeStateHolder = cookingModeStateHolder,
                        authoringViewModel = recipeAuthoringViewModel,
                    )
                }
                navState.currentDestination == CookBookDestination.AiChef && aiChefViewModel != null -> {
                    AiChefScreen(
                        viewModel = aiChefViewModel,
                        onOpenCookbook = { onNavigate(CookBookDestination.Cookbook) },
                    )
                }
                navState.currentDestination == CookBookDestination.Feed && feedViewModel != null -> {
                    FeedScreen(
                        viewModel = feedViewModel,
                        isSignedIn = session != null,
                        currentUserId = session?.userId,
                        onSignInClick = { onNavigate(CookBookDestination.Login) },
                        onOpenRecipeDetail = { recipe ->
                            catalogViewModel?.openRecipe(recipe)
                            onNavigate(CookBookDestination.Catalog)
                        },
                        onOpenCreatorProfile = onOpenPublicProfile,
                    )
                }
                navState.currentDestination == CookBookDestination.Profile && profileViewModel != null -> {
                    ProfileScreen(
                        viewModel = profileViewModel,
                        requestedUsername = activeProfileUsername,
                        isSignedIn = session != null,
                        onOpenRecipeDetail = { recipe ->
                            catalogViewModel?.openRecipe(recipe)
                            onNavigate(CookBookDestination.Catalog)
                        },
                        onSignOut = onSignOut,
                    )
                }
                else -> {
                    WorkspacePlaceholderContent(
                        destination = navState.currentDestination,
                        session = session,
                        onSignOut = onSignOut,
                        onSignInClick = { onNavigate(CookBookDestination.Login) },
                    )
                }
            }

            if (navState.moreSheetOpen) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(PastoralColors.Bark.copy(alpha = 0.35f))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = onCloseMoreSheet,
                        ),
                )
                MoreNavigationDrawer(
                    currentDestination = navState.currentDestination,
                    session = session,
                    onSelectDestination = onNavigate,
                    onSignOut = onSignOut,
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
        }

        OakBottomBar(
            currentDestination = navState.currentDestination,
            moreSheetOpen = navState.moreSheetOpen,
            onSelectDestination = onNavigate,
            onMoreClick = onToggleMoreSheet,
        )
        }

        if (cookingModeStateHolder != null) {
            val cookingState by cookingModeStateHolder.state.collectAsState()
            val activeTimers by cookingModeStateHolder.activeTimers.collectAsState()
            if (cookingState.isCookingModeOpen) {
                CookingModeOverlay(
                    uiState = cookingState,
                    activeTimers = activeTimers,
                    onPreviousStep = { cookingModeStateHolder.previousStep() },
                    onNextStep = { cookingModeStateHolder.nextStep() },
                    onChangeServings = { cookingModeStateHolder.setTargetServings(it) },
                    onToggleIngredient = { cookingModeStateHolder.toggleIngredient(it) },
                    onStartTimer = { cookingModeStateHolder.startStepTimer(it) },
                    onPauseTimer = { cookingModeStateHolder.pauseTimer(it) },
                    onResumeTimer = { cookingModeStateHolder.resumeTimer(it) },
                    onAddMinute = { cookingModeStateHolder.addMinute(it) },
                    onResetTimer = { cookingModeStateHolder.resetTimer(it) },
                    onDismissTimer = { cookingModeStateHolder.dismissTimer(it) },
                    onClose = { cookingModeStateHolder.closeCookingMode() },
                )
            }
        }
    }
}

@Composable
private fun OakTopHeader(
    session: AuthSession?,
    moreSheetOpen: Boolean,
    onBrandClick: () -> Unit,
    onAvatarClick: () -> Unit,
    onMenuClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(PastoralColors.Oak)
            .drawBehind {
                val trim = 2.dp.toPx()
                drawRect(PastoralColors.Cedar, Offset.Zero, Size(size.width, trim))
                drawRect(
                    PastoralColors.Mahogany,
                    Offset(0f, size.height - trim),
                    Size(size.width, trim),
                )
                drawRect(
                    PastoralColors.Bark,
                    Offset(0f, size.height - 2.dp.toPx()),
                    Size(size.width, 2.dp.toPx()),
                )
            }
            .windowInsetsPadding(WindowInsets.statusBars)
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            PixelKeycap(
                onClick = onBrandClick,
                containerColor = PastoralColors.ParchmentHi,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
            ) {
                CookBookPotIcon(sizeDp = 22.dp)
                Spacer(modifier = Modifier.size(8.dp))
                BasicText(
                    text = "CookBook",
                    style = typography.displayTitle.copy(fontSize = 16.spOrDefault()),
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (session != null) {
                    PixelKeycap(
                        onClick = onAvatarClick,
                        containerColor = PastoralColors.ParchmentHi,
                        contentPadding = PaddingValues(0.dp),
                        modifier = Modifier.size(44.dp),
                    ) {
                        val avatarUrl = session.avatarUrl
                        if (!avatarUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = avatarUrl,
                                contentDescription = session.displayName ?: "Profile",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        } else {
                            SectionPixelIcon(
                                destination = CookBookDestination.Profile,
                                sizeDp = 20.dp,
                            )
                        }
                    }
                } else {
                    PixelKeycap(
                        onClick = onAvatarClick,
                        containerColor = PastoralColors.Amber,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    ) {
                        BasicText(
                            text = "Sign in",
                            style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                        )
                    }
                }

                PixelKeycap(
                    onClick = onMenuClick,
                    containerColor = PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(0.dp),
                    modifier = Modifier.size(44.dp),
                ) {
                    BasicText(
                        text = if (moreSheetOpen) "✕" else "≡",
                        style = typography.displayTitle,
                    )
                }
            }
        }
    }
}

@Composable
private fun OakBottomBar(
    currentDestination: CookBookDestination,
    moreSheetOpen: Boolean,
    onSelectDestination: (CookBookDestination) -> Unit,
    onMoreClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(PastoralColors.Oak)
            .drawBehind {
                drawRect(PastoralColors.Bark, Offset.Zero, Size(size.width, 2.dp.toPx()))
                drawRect(
                    PastoralColors.Cedar,
                    Offset(0f, 2.dp.toPx()),
                    Size(size.width, 2.dp.toPx()),
                )
            }
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CookBookDestination.bottomBarDestinations.forEach { destination ->
                val active = !moreSheetOpen && currentDestination == destination
                BottomBarSlot(
                    label = destination.shortLabel,
                    active = active,
                    onClick = { onSelectDestination(destination) },
                    modifier = Modifier.weight(1f),
                    icon = {
                        SectionPixelIcon(
                            destination = destination,
                            sizeDp = 18.dp,
                        )
                    },
                )
            }
            BottomBarSlot(
                label = "More",
                active = moreSheetOpen,
                onClick = onMoreClick,
                modifier = Modifier.weight(1f),
                icon = {
                    BasicText(
                        text = "•••",
                        style = typography.pixelTag.copy(
                            color = if (moreSheetOpen) PastoralColors.Ink else PastoralColors.ParchmentHi,
                        ),
                    )
                },
            )
        }
    }
}

@Composable
private fun BottomBarSlot(
    label: String,
    active: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: @Composable () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Column(
        modifier = modifier
            .heightIn(min = 52.dp)
            .background(if (active) PastoralColors.Amber else Color.Transparent)
            .drawBehind {
                if (active) {
                    drawRect(PastoralColors.Gold, Offset.Zero, Size(size.width, 2.dp.toPx()))
                }
            }
            .clickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        icon()
        Spacer(modifier = Modifier.height(2.dp))
        BasicText(
            text = label,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = typography.navLabel.copy(
                color = if (active) PastoralColors.Ink else PastoralColors.ParchmentHi,
                fontWeight = if (active) FontWeight.Bold else FontWeight.SemiBold,
            ),
        )
    }
}

@Composable
private fun MoreNavigationDrawer(
    currentDestination: CookBookDestination,
    session: AuthSession?,
    onSelectDestination: (CookBookDestination) -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = LocalPastoralTypography.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(PastoralColors.Honey)
            .drawBehind {
                drawRect(PastoralColors.Bark, Offset.Zero, Size(size.width, 2.dp.toPx()))
            }
            .heightIn(max = 460.dp)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        DrawerGroup(
            title = "Discover",
            destinations = CookBookDestination.discoverDestinations,
            currentDestination = currentDestination,
            onSelect = onSelectDestination,
        )

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(PastoralColors.Bark.copy(alpha = 0.25f)),
        )

        DrawerGroup(
            title = "My Kitchen",
            destinations = CookBookDestination.kitchenDestinations,
            currentDestination = currentDestination,
            onSelect = onSelectDestination,
        )

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(PastoralColors.Bark.copy(alpha = 0.25f)),
        )

        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            BasicText(
                text = "Account",
                style = typography.displayLabel.copy(
                    color = PastoralColors.InkMuted,
                    fontWeight = FontWeight.Bold,
                ),
            )
            DrawerRowItem(
                destination = if (session != null) CookBookDestination.Profile else CookBookDestination.Login,
                label = if (session != null) "Profile" else "Sign in",
                active = currentDestination == CookBookDestination.Profile ||
                    currentDestination == CookBookDestination.Login,
                onClick = {
                    onSelectDestination(
                        if (session != null) CookBookDestination.Profile else CookBookDestination.Login,
                    )
                },
            )
            if (session != null) {
                PixelKeycap(
                    onClick = onSignOut,
                    containerColor = PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = "Sign out",
                        style = typography.displayLabel.copy(color = PastoralColors.Crimson),
                    )
                }
            }
        }
    }
}

@Composable
private fun DrawerGroup(
    title: String,
    destinations: List<CookBookDestination>,
    currentDestination: CookBookDestination,
    onSelect: (CookBookDestination) -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        BasicText(
            text = title,
            style = typography.displayLabel.copy(
                color = PastoralColors.InkMuted,
                fontWeight = FontWeight.Bold,
            ),
        )
        destinations.forEach { destination ->
            DrawerRowItem(
                destination = destination,
                label = destination.label,
                active = currentDestination == destination,
                onClick = { onSelect(destination) },
            )
        }
    }
}

@Composable
private fun DrawerRowItem(
    destination: CookBookDestination,
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 44.dp)
            .background(
                color = if (active) PastoralColors.ParchmentHi else Color.Transparent,
                shape = RoundedCornerShape(2.dp),
            )
            .then(
                if (active) {
                    Modifier
                        .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                        .drawBehind {
                            drawRect(
                                color = PastoralColors.Amber,
                                topLeft = Offset.Zero,
                                size = Size(4.dp.toPx(), size.height),
                            )
                        }
                } else {
                    Modifier
                },
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        SectionPixelIcon(destination = destination, sizeDp = 16.dp)
        BasicText(
            text = label,
            style = typography.displayLabel.copy(
                fontWeight = if (active) FontWeight.Bold else FontWeight.SemiBold,
            ),
        )
    }
}

@Composable
private fun LoadingLedgerView() {
    val typography = LocalPastoralTypography.current
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        PastoralLedgerCard(modifier = Modifier.padding(24.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                CookBookPotIcon(sizeDp = 28.dp)
                BasicText(
                    text = "Warming up your kitchen...",
                    style = typography.displayLabel,
                )
            }
        }
    }
}

@Composable
private fun WorkspacePlaceholderContent(
    destination: CookBookDestination,
    session: AuthSession?,
    onSignOut: () -> Unit,
    onSignInClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .scrollRibbon()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            SectionPixelIcon(destination = destination, sizeDp = 24.dp)
            Column(modifier = Modifier.weight(1f)) {
                BasicText(text = destination.label, style = typography.displayTitle)
                BasicText(text = destination.description, style = typography.bodyMuted)
            }
        }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    modifier = Modifier
                        .walnutPlaque()
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(
                        text = if (session != null) {
                            "SIGNED IN AS ${session.displayName ?: session.email ?: session.userId}"
                        } else {
                            "GUEST BROWSER MODE"
                        },
                        style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                    )
                }
                BasicText(
                    text = "Pastoral Ledger shell active. Feature screens for ${destination.label} plug in here.",
                    style = typography.body,
                )
                if (session == null) {
                    PixelKeycap(
                        onClick = onSignInClick,
                        containerColor = PastoralColors.Amber,
                    ) {
                        BasicText(
                            text = "Sign in to unlock My Kitchen",
                            style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                        )
                    }
                } else if (destination == CookBookDestination.Profile) {
                    PixelKeycap(
                        onClick = onSignOut,
                        containerColor = PastoralColors.ParchmentHi,
                    ) {
                        BasicText(
                            text = "Sign out",
                            style = typography.displayLabel.copy(color = PastoralColors.Crimson),
                        )
                    }
                }
            }
        }
    }
}

private fun Int.spOrDefault() = androidx.compose.ui.unit.TextUnit(
    this.toFloat(),
    androidx.compose.ui.unit.TextUnitType.Sp,
)
