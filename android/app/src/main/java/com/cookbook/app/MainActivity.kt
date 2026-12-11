package com.cookbook.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.cookbook.app.aichef.ui.AiChefViewModel
import com.cookbook.app.auth.AuthUiState
import com.cookbook.app.cookbook.ui.CookbookStateHolder
import com.cookbook.app.cookbook.ui.RecipeAuthoringViewModel
import com.cookbook.app.cooking.CookingModeStateHolder
import com.cookbook.app.feed.ui.FeedViewModel
import com.cookbook.app.grocery.ui.GroceryViewModel
import com.cookbook.app.health.ui.HealthViewModel
import com.cookbook.app.navigation.AppLinkParser
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.navigation.ShareIntentParser
import com.cookbook.app.planner.ui.PlannerViewModel
import com.cookbook.app.profile.ui.ProfileViewModel
import com.cookbook.app.ui.catalog.CatalogViewModel
import com.cookbook.app.ui.home.HomeViewModel
import com.cookbook.app.ui.shell.CookBookShell
import com.cookbook.app.ui.theme.PastoralLedgerTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    private val container by lazy { (application as CookBookApplication).container }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        lifecycleScope.launch {
            container.authController.initialize()
            handleIncomingIntent(intent)
        }

        setContent {
            PastoralLedgerTheme {
                val authState by container.authController.uiState.collectAsStateWithLifecycle()
                val navState by container.navStateHolder.state.collectAsStateWithLifecycle()
                val isSignedIn = authState is AuthUiState.SignedIn

                LaunchedEffect(isSignedIn) {
                    if (isSignedIn) {
                        container.navStateHolder.onAuthCompleted()
                    }
                }

                val plannerViewModel = remember(isSignedIn) {
                    if (isSignedIn) PlannerViewModel(container.plannerRepository) else null
                }
                val healthViewModel = remember(isSignedIn) {
                    if (isSignedIn) HealthViewModel(container.healthRepository) else null
                }
                val groceryViewModel = remember(isSignedIn) {
                    if (isSignedIn) GroceryViewModel(container.groceryRepository) else null
                }
                val cookbookStateHolder = remember(isSignedIn) {
                    if (isSignedIn) {
                        CookbookStateHolder(container.cookbookRepository, lifecycleScope)
                    } else {
                        null
                    }
                }
                val recipeAuthoringViewModel = remember(isSignedIn) {
                    if (isSignedIn) RecipeAuthoringViewModel(container.cookbookRepository) else null
                }
                val cookingModeStateHolder = remember {
                    CookingModeStateHolder(container.cookingTimerGateway)
                }
                val homeViewModel = remember {
                    HomeViewModel(container.homeRepository)
                }
                val catalogViewModel = remember {
                    CatalogViewModel(container.catalogRepository)
                }
                val aiChefViewModel = remember(isSignedIn) {
                    if (isSignedIn) AiChefViewModel(container.aiChefRepository) else null
                }
                val feedViewModel = remember {
                    FeedViewModel(container.feedRepository)
                }
                val profileViewModel = remember {
                    ProfileViewModel(container.profileRepository)
                }
                var activeProfileUsername by remember { mutableStateOf<String?>(null) }

                LaunchedEffect(navState.pendingCatalogRecipeId) {
                    val recipeId = navState.pendingCatalogRecipeId ?: return@LaunchedEffect
                    catalogViewModel.openRecipeById(recipeId)
                    container.navStateHolder.consumePendingCatalogRecipeId()
                }

                LaunchedEffect(navState.pendingProfileUsername) {
                    val username = navState.pendingProfileUsername ?: return@LaunchedEffect
                    activeProfileUsername = username
                    container.navStateHolder.consumePendingProfileUsername()
                }

                LaunchedEffect(isSignedIn, navState.pendingImportInput) {
                    if (!isSignedIn) return@LaunchedEffect
                    val importInput = navState.pendingImportInput ?: return@LaunchedEffect
                    recipeAuthoringViewModel?.startImport(importInput)
                    container.navStateHolder.consumePendingImportInput()
                }

                CookBookShell(
                    authState = authState,
                    navState = navState,
                    onNavigate = { destination ->
                        if (destination == CookBookDestination.Profile) {
                            activeProfileUsername = null
                        }
                        container.navStateHolder.navigateTo(destination, isSignedIn)
                    },
                    onToggleMoreSheet = { container.navStateHolder.toggleMoreSheet() },
                    onCloseMoreSheet = { container.navStateHolder.closeMoreSheet() },
                    onSignInWithEmail = { email, password ->
                        lifecycleScope.launch {
                            container.authController.signInWithEmail(email, password)
                        }
                    },
                    onSignUpWithEmail = { email, password, displayName ->
                        lifecycleScope.launch {
                            container.authController.signUpWithEmail(email, password, displayName)
                        }
                    },
                    onContinueWithGoogle = {
                        lifecycleScope.launch {
                            val oauthUrl = container.authController.buildGoogleOAuthUrl()
                            CustomTabsIntent.Builder()
                                .build()
                                .launchUrl(this@MainActivity, Uri.parse(oauthUrl))
                        }
                    },
                    onSignOut = {
                        lifecycleScope.launch {
                            container.authController.signOut()
                        }
                    },
                    plannerViewModel = plannerViewModel,
                    healthViewModel = healthViewModel,
                    groceryViewModel = groceryViewModel,
                    cookbookStateHolder = cookbookStateHolder,
                    recipeAuthoringViewModel = recipeAuthoringViewModel,
                    cookingModeStateHolder = cookingModeStateHolder,
                    homeViewModel = homeViewModel,
                    catalogViewModel = catalogViewModel,
                    aiChefViewModel = aiChefViewModel,
                    feedViewModel = feedViewModel,
                    profileViewModel = profileViewModel,
                    activeProfileUsername = activeProfileUsername,
                    onOpenPublicProfile = { username ->
                        activeProfileUsername = username
                        container.navStateHolder.openPublicProfile(username)
                    },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        lifecycleScope.launch {
            handleIncomingIntent(intent)
        }
    }

    private suspend fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
            val sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
            val parsed = ShareIntentParser.parseSharedText(sharedText, sharedSubject) ?: return
            val signedIn = container.authController.uiState.value is AuthUiState.SignedIn
            container.navStateHolder.openImportRecipe(parsed, isSignedIn = signedIn)
            return
        }

        val data = intent?.dataString ?: return
        val catalogRecipeId = AppLinkParser.parseCatalogRecipeId(data)
        if (catalogRecipeId != null) {
            container.navStateHolder.openCatalogRecipe(catalogRecipeId)
            return
        }
        val profileUsername = AppLinkParser.parseProfileUsername(data)
        if (profileUsername != null) {
            container.navStateHolder.openPublicProfile(profileUsername)
            return
        }
        container.authController.handleDeepLink(data)
    }
}
