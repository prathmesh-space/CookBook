package com.cookbook.app.domain.scaling

import com.cookbook.app.domain.model.RecipeIngredient
import org.junit.Assert.assertEquals
import org.junit.Test

class CulinaryScalingTest {

    @Test
    fun `clampServings enforces 1 to 24 bounds`() {
        assertEquals(1, CulinaryScaling.clampServings(0))
        assertEquals(1, CulinaryScaling.clampServings(-5))
        assertEquals(4, CulinaryScaling.clampServings(4))
        assertEquals(24, CulinaryScaling.clampServings(30))
    }

    @Test
    fun `formatCulinaryAmount uses kitchen fractions for non-metric units`() {
        assertEquals("1/2", CulinaryScaling.formatCulinaryAmount(0.5, "cup"))
        assertEquals("1 1/2", CulinaryScaling.formatCulinaryAmount(1.5, "tbsp"))
        assertEquals("1/3", CulinaryScaling.formatCulinaryAmount(0.33, "cup"))
        assertEquals("2/3", CulinaryScaling.formatCulinaryAmount(0.67, "cup"))
        assertEquals("3/4", CulinaryScaling.formatCulinaryAmount(0.75, "tsp"))
        assertEquals("1/8", CulinaryScaling.formatCulinaryAmount(0.125, "tsp"))
        assertEquals("2", CulinaryScaling.formatCulinaryAmount(2.01, "cloves"))
    }

    @Test
    fun `formatCulinaryAmount preserves metric decimals without fractions`() {
        assertEquals("250", CulinaryScaling.formatCulinaryAmount(250.0, "g"))
        assertEquals("1.5", CulinaryScaling.formatCulinaryAmount(1.5, "kg"))
        assertEquals("0.5", CulinaryScaling.formatCulinaryAmount(0.5, "L"))
        assertEquals("125.25", CulinaryScaling.formatCulinaryAmount(125.25, "ml"))
        assertEquals("0.33", CulinaryScaling.formatCulinaryAmount(0.33, "grams."))
    }

    @Test
    fun `formatCulinaryAmount falls back to decimal for off-grid non-metric values`() {
        assertEquals("0.42", CulinaryScaling.formatCulinaryAmount(0.42, "tsp"))
        assertEquals("0", CulinaryScaling.formatCulinaryAmount(0.0, "cup"))
    }

    @Test
    fun `scaleIngredients scales quantities from baseServings to targetServings`() {
        val ingredients = listOf(
            RecipeIngredient(name = "Flour", amount = 2.0, unit = "cup"),
            RecipeIngredient(name = "Butter", amount = 100.0, unit = "g"),
            RecipeIngredient(name = "Vanilla", amount = 1.0, unit = "tsp"),
        )

        val scaled = CulinaryScaling.scaleIngredients(
            ingredients = ingredients,
            baseServings = 4,
            targetServings = 6,
        )

        assertEquals(3, scaled.size)
        assertEquals("3", scaled[0].formattedAmount)
        assertEquals("150", scaled[1].formattedAmount)
        assertEquals("1 1/2", scaled[2].formattedAmount)
    }
}
