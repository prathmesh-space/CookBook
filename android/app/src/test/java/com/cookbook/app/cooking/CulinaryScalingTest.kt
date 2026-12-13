package com.cookbook.app.cooking

import com.cookbook.app.cookbook.domain.RecipeIngredient
import com.cookbook.app.domain.scaling.CulinaryScaling
import org.junit.Assert.assertEquals
import org.junit.Test

class CulinaryScalingTest {

    @Test
    fun `formats non-metric quantities with culinary fractions`() {
        assertEquals("1/2", CulinaryScaling.formatCulinaryAmount(0.5, "cup"))
        assertEquals("1 1/2", CulinaryScaling.formatCulinaryAmount(1.5, "tsp"))
        assertEquals("1/3", CulinaryScaling.formatCulinaryAmount(0.33, "tbsp"))
        assertEquals("2 3/4", CulinaryScaling.formatCulinaryAmount(2.75, "cups"))
        assertEquals("1", CulinaryScaling.formatCulinaryAmount(1.01, "cup"))
    }

    @Test
    fun `keeps metric weights and volumes as clean decimals`() {
        assertEquals("250", CulinaryScaling.formatCulinaryAmount(250.0, "g"))
        assertEquals("1.5", CulinaryScaling.formatCulinaryAmount(1.5, "kg"))
        assertEquals("0.25", CulinaryScaling.formatCulinaryAmount(0.25, "ml"))
        assertEquals("2.5", CulinaryScaling.formatCulinaryAmount(2.5, "L"))
    }

    @Test
    fun `scales ingredients from base servings to clamped target servings`() {
        val ingredients = listOf(
            RecipeIngredient(name = "Flour", amount = 2.0, unit = "cup"),
            RecipeIngredient(name = "Salt", amount = 1.0, unit = "tsp"),
        )
        val scaled = CulinaryScaling.scaleIngredients(ingredients, baseServings = 4, targetServings = 6)
        assertEquals(2, scaled.size)
        assertEquals("3", scaled[0].formattedAmount)
        assertEquals("1 1/2", scaled[1].formattedAmount)

        assertEquals(1, CulinaryScaling.clampServings(0))
        assertEquals(24, CulinaryScaling.clampServings(50))
    }
}
