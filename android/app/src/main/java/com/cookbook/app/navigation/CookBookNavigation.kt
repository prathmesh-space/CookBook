package com.cookbook.app.navigation

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class CookBookSectionGroup {
    Discover,
    MyKitchen,
    Account,
}

enum class CookBookDestination(
    val route: String,
    val label: String,
    val shortLabel: String,
    val description: String,
    val requiresAuth: Boolean,
    val group: CookBookSectionGroup? = null,
) {
    Home(
        route = "home",
        label = "Home",
        shortLabel = "Home",
        description = "Overview of CookBook workspaces, public discovery, and personal planning.",
        requiresAuth = false,
        group = CookBookSectionGroup.Discover,
    ),
    Catalog(
        route = "catalog",
        label = "Catalog",
        shortLabel = "Catalog",
        description = "Browse and filter curated and community Published Recipes by diet, cuisine, and Meal Slot.",
        requiresAuth = false,
        group = CookBookSectionGroup.Discover,
    ),
    Feed(
        route = "feed",
        label = "Feed",
        shortLabel = "Feed",
        description = "Discover community Published Recipes, like dishes, and join the conversation.",
        requiresAuth = false,
        group = CookBookSectionGroup.Discover,
    ),
    Cookbook(
        route = "cookbook",
        label = "Cookbook",
        shortLabel = "Cookbook",
        description = "Manage saved snapshot copies, custom-authored Recipes, and AI-generated dishes in one private library.",
        requiresAuth = true,
        group = CookBookSectionGroup.MyKitchen,
    ),
    AiChef(
        route = "ai-chef",
        label = "AI Chef",
        shortLabel = "AI Chef",
        description = "Generate structured Recipes tailored to your Meal Slot, pantry ingredients, and dietary constraints.",
        requiresAuth = true,
        group = CookBookSectionGroup.MyKitchen,
    ),
    Planner(
        route = "planner",
        label = "Meal Planner",
        shortLabel = "Planner",
        description = "Schedule Meals on local calendar dates across Breakfast, Lunch, Dinner, and Snack Meal Slots.",
        requiresAuth = true,
        group = CookBookSectionGroup.MyKitchen,
    ),
    GroceryList(
        route = "grocery-list",
        label = "Grocery List",
        shortLabel = "Grocery",
        description = "Aggregate scaled ingredients from scheduled Meals or Recipes alongside manual pantry items.",
        requiresAuth = true,
        group = CookBookSectionGroup.MyKitchen,
    ),
    Health(
        route = "health",
        label = "Health",
        shortLabel = "Health",
        description = "Set daily Nutrition Goals and compare scheduled Meals against calorie and macro targets.",
        requiresAuth = true,
        group = CookBookSectionGroup.MyKitchen,
    ),
    Profile(
        route = "profile",
        label = "Profile",
        shortLabel = "Profile",
        description = "Your CookBook Public Profile, Top 3 favorite Recipes, and account settings.",
        requiresAuth = true,
        group = CookBookSectionGroup.Account,
    ),
    Login(
        route = "login",
        label = "Sign in",
        shortLabel = "Sign in",
        description = "Sign in with email/password or Google OAuth to access your personal kitchen.",
        requiresAuth = false,
    );

    companion object {
        val bottomBarDestinations: List<CookBookDestination> = listOf(
            Home,
            Catalog,
            Cookbook,
            Planner,
        )

        val discoverDestinations: List<CookBookDestination> =
            entries.filter { it.group == CookBookSectionGroup.Discover }

        val kitchenDestinations: List<CookBookDestination> =
            entries.filter { it.group == CookBookSectionGroup.MyKitchen }
    }
}

data class CookBookNavState(
    val currentDestination: CookBookDestination = CookBookDestination.Home,
    val moreSheetOpen: Boolean = false,
    val pendingAuthDestination: CookBookDestination? = null,
    val pendingCatalogRecipeId: String? = null,
    val pendingProfileUsername: String? = null,
    val pendingImportInput: SharedRecipeInput? = null,
)

class CookBookNavStateHolder {
    private val _state = MutableStateFlow(CookBookNavState())
    val state: StateFlow<CookBookNavState> = _state.asStateFlow()

    fun navigateTo(destination: CookBookDestination, isSignedIn: Boolean) {
        if (destination.requiresAuth && !isSignedIn) {
            _state.value = _state.value.copy(
                currentDestination = CookBookDestination.Login,
                moreSheetOpen = false,
                pendingAuthDestination = destination,
            )
            return
        }
        _state.value = _state.value.copy(
            currentDestination = destination,
            moreSheetOpen = false,
            pendingAuthDestination = null,
        )
    }

    fun toggleMoreSheet() {
        _state.value = _state.value.copy(moreSheetOpen = !_state.value.moreSheetOpen)
    }

    fun closeMoreSheet() {
        if (_state.value.moreSheetOpen) {
            _state.value = _state.value.copy(moreSheetOpen = false)
        }
    }

    fun onAuthCompleted() {
        val target = _state.value.pendingAuthDestination ?: CookBookDestination.Home
        _state.value = _state.value.copy(
            currentDestination = target,
            moreSheetOpen = false,
            pendingAuthDestination = null,
        )
    }

    fun openCatalogRecipe(recipeId: String) {
        _state.value = _state.value.copy(
            currentDestination = CookBookDestination.Catalog,
            moreSheetOpen = false,
            pendingCatalogRecipeId = recipeId,
        )
    }

    fun consumePendingCatalogRecipeId() {
        if (_state.value.pendingCatalogRecipeId != null) {
            _state.value = _state.value.copy(pendingCatalogRecipeId = null)
        }
    }

    fun openPublicProfile(username: String) {
        val cleaned = username.trim().removePrefix("@")
        if (cleaned.isBlank()) return
        _state.value = _state.value.copy(
            currentDestination = CookBookDestination.Profile,
            moreSheetOpen = false,
            pendingProfileUsername = cleaned,
        )
    }

    fun consumePendingProfileUsername() {
        if (_state.value.pendingProfileUsername != null) {
            _state.value = _state.value.copy(pendingProfileUsername = null)
        }
    }

    fun openImportRecipe(input: SharedRecipeInput, isSignedIn: Boolean) {
        if (!isSignedIn) {
            _state.value = _state.value.copy(
                currentDestination = CookBookDestination.Login,
                moreSheetOpen = false,
                pendingAuthDestination = CookBookDestination.Cookbook,
                pendingImportInput = input,
            )
            return
        }
        _state.value = _state.value.copy(
            currentDestination = CookBookDestination.Cookbook,
            moreSheetOpen = false,
            pendingAuthDestination = null,
            pendingImportInput = input,
        )
    }

    fun consumePendingImportInput() {
        if (_state.value.pendingImportInput != null) {
            _state.value = _state.value.copy(pendingImportInput = null)
        }
    }
}
