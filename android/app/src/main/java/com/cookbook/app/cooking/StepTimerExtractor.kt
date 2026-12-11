package com.cookbook.app.cooking

import kotlin.math.roundToInt

data class StepTimerSpec(
    val id: String,
    val label: String,
    val durationSeconds: Int,
)

private const val NUMBER_TOKEN = """(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)"""

private val DURATION_PATTERN = Regex(
    """(?<![./\d])\b(\d+)\s*(?:hours?|hrs?)\s*(?:and\s+)?(\d+)\s*(?:minutes?|mins?)\b|(?<![./\d])\b($NUMBER_TOKEN)(?:\s*(?:-|–|to)\s*($NUMBER_TOKEN))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b""",
    RegexOption.IGNORE_CASE,
)

private val WHITESPACE_REGEX = Regex("""\s+""")
private val MIXED_FRACTION_REGEX = Regex("""^(\d+)\s+(\d+)/(\d+)$""")
private val SIMPLE_FRACTION_REGEX = Regex("""^(\d+)/(\d+)$""")

private fun parseNumericToken(token: String): Double {
    val normalized = token.trim().replace(WHITESPACE_REGEX, " ")
    MIXED_FRACTION_REGEX.matchEntire(normalized)?.let { match ->
        val whole = match.groupValues[1].toDoubleOrNull() ?: return Double.NaN
        val num = match.groupValues[2].toDoubleOrNull() ?: return Double.NaN
        val den = match.groupValues[3].toDoubleOrNull() ?: return Double.NaN
        return if (den > 0.0) whole + num / den else Double.NaN
    }
    SIMPLE_FRACTION_REGEX.matchEntire(normalized)?.let { match ->
        val num = match.groupValues[1].toDoubleOrNull() ?: return Double.NaN
        val den = match.groupValues[2].toDoubleOrNull() ?: return Double.NaN
        return if (den > 0.0) num / den else Double.NaN
    }
    return normalized.toDoubleOrNull() ?: Double.NaN
}

private fun normalizeShortUnit(rawUnit: String): Pair<String, Int> {
    val lower = rawUnit.lowercase()
    return when {
        lower.startsWith("h") -> "hr" to 3600
        lower.startsWith("m") -> "min" to 60
        else -> "sec" to 1
    }
}

/**
 * Extracts explicit cooking durations from a Recipe step instruction string.
 * Range expressions (e.g. "10-12 minutes") use the lower bound so cooks check early.
 */
fun extractStepTimers(stepText: String): List<StepTimerSpec> {
    if (stepText.isBlank()) return emptyList()

    val specs = mutableListOf<StepTimerSpec>()
    val seenIds = mutableSetOf<String>()

    for (match in DURATION_PATTERN.findAll(stepText)) {
        val compoundHoursRaw = match.groupValues[1]
        val compoundMinutesRaw = match.groupValues[2]
        val startRaw = match.groupValues[3]
        val endRaw = match.groupValues[4]
        val unitRaw = match.groupValues[5]

        val label: String
        val durationSeconds: Int

        if (compoundHoursRaw.isNotEmpty() && compoundMinutesRaw.isNotEmpty()) {
            val hours = compoundHoursRaw.toIntOrNull() ?: continue
            val minutes = compoundMinutesRaw.toIntOrNull() ?: continue
            durationSeconds = hours * 3600 + minutes * 60
            label = "$hours hr $minutes min"
        } else if (startRaw.isNotEmpty() && unitRaw.isNotEmpty()) {
            val cleanStart = startRaw.trim().replace(WHITESPACE_REGEX, " ")
            val cleanEnd = endRaw.trim().replace(WHITESPACE_REGEX, " ").takeIf { it.isNotEmpty() }
            val lowerBound = parseNumericToken(cleanStart)
            if (!lowerBound.isFinite()) continue
            val upperBound = cleanEnd?.let(::parseNumericToken)
            val (shortUnit, multiplier) = normalizeShortUnit(unitRaw)
            durationSeconds = (lowerBound * multiplier).roundToInt()
            label = if (upperBound != null && upperBound.isFinite() && upperBound > lowerBound) {
                "$cleanStart-$cleanEnd $shortUnit"
            } else {
                "$cleanStart $shortUnit"
            }
        } else {
            continue
        }

        if (durationSeconds <= 0) continue

        val id = "${label.lowercase().replace(WHITESPACE_REGEX, "-")}-$durationSeconds"
        if (!seenIds.add(id)) continue

        specs += StepTimerSpec(
            id = id,
            label = label,
            durationSeconds = durationSeconds,
        )
    }

    return specs
}

/**
 * Formats a countdown in seconds as MM:SS (or H:MM:SS for 1+ hours).
 */
fun formatTimerClock(totalSeconds: Int): String {
    val safeSeconds = if (totalSeconds > 0) totalSeconds else 0
    val hours = safeSeconds / 3600
    val minutes = (safeSeconds % 3600) / 60
    val seconds = safeSeconds % 60
    return if (hours > 0) {
        "%d:%02d:%02d".format(hours, minutes, seconds)
    } else {
        "%02d:%02d".format(minutes, seconds)
    }
}
