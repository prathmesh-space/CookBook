package com.cookbook.app.navigation

import java.net.URI

sealed class SharedRecipeInput {
    data class Url(val url: String) : SharedRecipeInput()
    data class Text(
        val text: String,
        val sourceUrl: String? = null,
    ) : SharedRecipeInput()
}

object ShareIntentParser {
    private val urlRegex = Regex("""https?://[^\s<>"']+""", RegexOption.IGNORE_CASE)

    fun parseSharedText(
        sharedText: String?,
        subject: String? = null,
    ): SharedRecipeInput? {
        val trimmed = sharedText?.trim().orEmpty()
        if (trimmed.isEmpty()) return null

        val matchedUrl = urlRegex.find(trimmed)?.value?.trimEnd('.', ',', ')', ']', ';')
        if (matchedUrl != null && isValidHttpUrl(matchedUrl)) {
            val remainingText = trimmed.replace(matchedUrl, "").trim()
            val isShortShareCaption = remainingText.length < 120 && !remainingText.contains('\n')
            if (remainingText.isEmpty() || isShortShareCaption) {
                return SharedRecipeInput.Url(url = matchedUrl)
            }
            return SharedRecipeInput.Text(
                text = trimmed,
                sourceUrl = matchedUrl,
            )
        }

        val combined = if (!subject.isNullOrBlank() && !trimmed.startsWith(subject.trim())) {
            "${subject.trim()}\n$trimmed"
        } else {
            trimmed
        }
        return SharedRecipeInput.Text(text = combined)
    }

    private fun isValidHttpUrl(value: String): Boolean {
        val uri = runCatching { URI(value) }.getOrNull() ?: return false
        val scheme = uri.scheme?.lowercase() ?: return false
        return (scheme == "http" || scheme == "https") && !uri.host.isNullOrBlank()
    }
}
