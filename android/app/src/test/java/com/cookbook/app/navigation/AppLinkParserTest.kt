package com.cookbook.app.navigation

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AppLinkParserTest {

    @Test
    fun `parseCatalogRecipeId extracts id from https catalog url`() {
        assertEquals(
            "recipe-123",
            AppLinkParser.parseCatalogRecipeId("https://cookbook.app/catalog/recipe-123"),
        )
        assertEquals(
            "abc_456",
            AppLinkParser.parseCatalogRecipeId("https://www.cookbook.app/catalog/abc_456?ref=share"),
        )
    }

    @Test
    fun `parseCatalogRecipeId extracts id from custom scheme catalog url`() {
        assertEquals(
            "recipe-789",
            AppLinkParser.parseCatalogRecipeId("cookbook://catalog/recipe-789"),
        )
    }

    @Test
    fun `parseCatalogRecipeId returns null for non-catalog or empty paths`() {
        assertNull(AppLinkParser.parseCatalogRecipeId("https://cookbook.app/catalog"))
        assertNull(AppLinkParser.parseCatalogRecipeId("https://cookbook.app/catalog/"))
        assertNull(AppLinkParser.parseCatalogRecipeId("https://cookbook.app/u/chef"))
        assertNull(AppLinkParser.parseCatalogRecipeId("cookbook://auth/callback?code=123"))
        assertNull(AppLinkParser.parseCatalogRecipeId("not a url"))
    }
}
