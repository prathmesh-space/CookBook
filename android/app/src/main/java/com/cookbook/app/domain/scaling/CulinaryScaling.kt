package com.cookbook.app.domain.scaling

import com.cookbook.app.cookbook.domain.RecipeIngredient as CookbookRecipeIngredient
import com.cookbook.app.domain.model.RecipeIngredient
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.roundToInt

data class ScaledIngredient(
    val name: String,
    val unit: String,
    val baseAmount: Double,
    val scaledAmount: Double,
    val formattedAmount: String,
)

object CulinaryScaling {
    const val MIN_SERVINGS = 1
    const val MAX_SERVINGS = 24
    private const val FRACTION_SNAP_TOLERANCE = 0.02

    private val metricDecimalUnits = setOf(
        "g",
        "gram",
        "grams",
        "kg",
        "kilogram",
        "kilograms",
        "mg",
        "milligram",
        "milligrams",
        "ml",
        "milliliter",
        "milliliters",
        "l",
        "liter",
        "liters",
    )

    private val culinaryFractions = listOf(
        1.0 / 8.0 to "1/8",
        1.0 / 4.0 to "1/4",
        1.0 / 3.0 to "1/3",
        3.0 / 8.0 to "3/8",
        1.0 / 2.0 to "1/2",
        5.0 / 8.0 to "5/8",
        2.0 / 3.0 to "2/3",
        3.0 / 4.0 to "3/4",
        7.0 / 8.0 to "7/8",
    )

    fun clampServings(value: Int): Int = value.coerceIn(MIN_SERVINGS, MAX_SERVINGS)

    fun roundToTwoDecimals(value: Double): Double {
        if (!value.isFinite() || value <= 0.0) return 0.0
        return ((value + 1e-9) * 100.0).roundToInt() / 100.0
    }

    fun formatScaledAmount(amount: Double): String {
        val rounded = roundToTwoDecimals(amount)
        if (rounded == 0.0) return "0"
        val asInt = rounded.toInt()
        return if (rounded == asInt.toDouble()) {
            asInt.toString()
        } else {
            rounded.toBigDecimal().stripTrailingZeros().toPlainString()
        }
    }

    fun formatCulinaryAmount(amount: Double, unit: String = ""): String {
        val normalizedUnit = unit.trim().trimEnd('.').lowercase()
        if (normalizedUnit in metricDecimalUnits) {
            return formatScaledAmount(amount)
        }

        val rounded = roundToTwoDecimals(amount)
        if (rounded == 0.0) return "0"

        val whole = floor(rounded).toInt()
        val frac = rounded - whole
        if (whole > 0 && frac < FRACTION_SNAP_TOLERANCE) {
            return whole.toString()
        }
        if (frac >= 1.0 - FRACTION_SNAP_TOLERANCE) {
            return (whole + 1).toString()
        }

        var bestLabel: String? = null
        var bestDiff = FRACTION_SNAP_TOLERANCE
        for ((value, label) in culinaryFractions) {
            val diff = abs(frac - value)
            if (diff <= bestDiff) {
                bestDiff = diff
                bestLabel = label
            }
        }

        if (bestLabel != null) {
            return if (whole > 0) "$whole $bestLabel" else bestLabel
        }

        return formatScaledAmount(rounded)
    }

    fun scaleIngredients(
        ingredients: List<RecipeIngredient>,
        baseServings: Int,
        targetServings: Int,
    ): List<ScaledIngredient> = scaleIngredients(
        ingredients = ingredients,
        baseServings = baseServings,
        targetServings = targetServings,
        name = { it.name },
        amount = { it.amount },
        unit = { it.unit },
    )

    @JvmName("scaleCookbookIngredients")
    fun scaleIngredients(
        ingredients: List<CookbookRecipeIngredient>,
        baseServings: Int,
        targetServings: Int,
    ): List<ScaledIngredient> = scaleIngredients(
        ingredients = ingredients,
        baseServings = baseServings,
        targetServings = targetServings,
        name = { it.name },
        amount = { it.amount },
        unit = { it.unit },
    )

    private inline fun <T> scaleIngredients(
        ingredients: List<T>,
        baseServings: Int,
        targetServings: Int,
        name: (T) -> String,
        amount: (T) -> Double,
        unit: (T) -> String,
    ): List<ScaledIngredient> {
        val safeBase = if (baseServings >= 1) baseServings else 1
        val safeTarget = clampServings(targetServings)
        val ratio = safeTarget.toDouble() / safeBase.toDouble()

        return ingredients.map { ingredient ->
            val baseAmount = amount(ingredient)
            val ingredientUnit = unit(ingredient)
            val scaledAmount = roundToTwoDecimals(baseAmount * ratio)
            ScaledIngredient(
                name = name(ingredient),
                unit = ingredientUnit,
                baseAmount = baseAmount,
                scaledAmount = scaledAmount,
                formattedAmount = formatCulinaryAmount(scaledAmount, ingredientUnit),
            )
        }
    }
}
