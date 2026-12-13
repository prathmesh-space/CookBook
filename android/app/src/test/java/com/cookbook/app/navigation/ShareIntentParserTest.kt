package com.cookbook.app.navigation

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ShareIntentParserTest {

    @Test
    fun `parses pure http or https url as Url import mode`() {
        val parsed = ShareIntentParser.parseSharedText("  https://www.seriouseats.com/pasta-recipe  ")
        assertEquals(
            SharedRecipeInput.Url(url = "https://www.seriouseats.com/pasta-recipe"),
            parsed,
        )
    }

    @Test
    fun `extracts url from YouTube or Instagram share snippet when surrounding text is short`() {
        val parsed = ShareIntentParser.parseSharedText(
            sharedText = "Crispy Garlic Noodles https://www.instagram.com/reel/C9xyz123/?igsh=abc",
            subject = "Crispy Garlic Noodles",
        )
        assertEquals(
            SharedRecipeInput.Url(url = "https://www.instagram.com/reel/C9xyz123/?igsh=abc"),
            parsed,
        )
    }

    @Test
    fun `parses multi-line recipe text with optional source url as Text import mode`() {
        val recipeText = """
            Grandma's Tomato Soup
            Ingredients:
            - 4 ripe tomatoes
            - 2 tbsp olive oil
            - 1 clove garlic
            Instructions:
            1. Roast tomatoes with garlic at 400F for 25 minutes.
            2. Blend until smooth and simmer with basil.
            Source: https://example.com/tomato-soup
        """.trimIndent()

        val parsed = ShareIntentParser.parseSharedText(recipeText)
        assertEquals(
            SharedRecipeInput.Text(
                text = recipeText,
                sourceUrl = "https://example.com/tomato-soup",
            ),
            parsed,
        )
    }

    @Test
    fun `returns null for blank or whitespace-only shared text`() {
        assertNull(ShareIntentParser.parseSharedText(null))
        assertNull(ShareIntentParser.parseSharedText("   \n\t  "))
    }
}
