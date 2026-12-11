package com.cookbook.app.navigation

import java.net.URI

object AppLinkParser {
    fun parseCatalogRecipeId(uriString: String): String? {
        val uri = runCatching { URI(uriString) }.getOrNull() ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        val path = uri.path ?: return null

        return when (scheme) {
            "https", "http" -> {
                val segments = path.split('/').filter { it.isNotBlank() }
                if (segments.size == 2 && segments[0] == "catalog") segments[1] else null
            }
            "cookbook" -> {
                if (uri.host == "catalog") {
                    val segments = path.split('/').filter { it.isNotBlank() }
                    if (segments.size == 1) segments[0] else null
                } else {
                    null
                }
            }
            else -> null
        }
    }
}
