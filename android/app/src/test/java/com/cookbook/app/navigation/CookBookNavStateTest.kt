package com.cookbook.app.navigation

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CookBookNavStateTest {

    @Test
    fun bottomBarExposesExactFourPrimaryDestinationsMatchingWebShell() {
        assertEquals(
            listOf(
                CookBookDestination.Home,
                CookBookDestination.Catalog,
                CookBookDestination.Cookbook,
                CookBookDestination.Planner,
            ),
            CookBookDestination.bottomBarDestinations,
        )
    }

    @Test
    fun navigatingToPublicDestinationUpdatesCurrentAndClosesMoreSheet() {
        val state = CookBookNavStateHolder()
        state.toggleMoreSheet()
        assertTrue(state.state.value.moreSheetOpen)

        state.navigateTo(CookBookDestination.Feed, isSignedIn = false)

        val current = state.state.value
        assertEquals(CookBookDestination.Feed, current.currentDestination)
        assertFalse(current.moreSheetOpen)
        assertNull(current.pendingAuthDestination)
    }

    @Test
    fun navigatingToPersonalWorkspaceWhileSignedOutRedirectsToLoginAndSavesPendingDestination() {
        val state = CookBookNavStateHolder()

        state.navigateTo(CookBookDestination.Cookbook, isSignedIn = false)

        val current = state.state.value
        assertEquals(CookBookDestination.Login, current.currentDestination)
        assertEquals(CookBookDestination.Cookbook, current.pendingAuthDestination)
    }

    @Test
    fun onAuthCompletedNavigatesToPendingDestinationAndClearsIt() {
        val state = CookBookNavStateHolder()
        state.navigateTo(CookBookDestination.Planner, isSignedIn = false)

        state.onAuthCompleted()

        val current = state.state.value
        assertEquals(CookBookDestination.Planner, current.currentDestination)
        assertNull(current.pendingAuthDestination)
    }

    @Test
    fun toggleMoreSheetTogglesOpenState() {
        val state = CookBookNavStateHolder()
        assertFalse(state.state.value.moreSheetOpen)

        state.toggleMoreSheet()
        assertTrue(state.state.value.moreSheetOpen)

        state.toggleMoreSheet()
        assertFalse(state.state.value.moreSheetOpen)
    }

    @Test
    fun openPublicProfileNavigatesToProfileAndExposesPendingUsername() {
        val state = CookBookNavStateHolder()
        state.toggleMoreSheet()

        state.openPublicProfile("chef_aria")

        val current = state.state.value
        assertEquals(CookBookDestination.Profile, current.currentDestination)
        assertFalse(current.moreSheetOpen)
        assertEquals("chef_aria", current.pendingProfileUsername)

        state.consumePendingProfileUsername()
        assertNull(state.state.value.pendingProfileUsername)
    }
}
