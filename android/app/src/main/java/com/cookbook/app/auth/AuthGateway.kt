package com.cookbook.app.auth

interface AuthGateway {
    suspend fun restoreSession(): AuthSession?
    suspend fun signInWithEmail(email: String, password: String): AuthResult
    suspend fun signUpWithEmail(email: String, password: String, displayName: String?): AuthResult
    suspend fun buildGoogleOAuthUrl(redirectUrl: String = COOKBOOK_AUTH_REDIRECT_URI): String
    suspend fun handleDeepLink(uri: String): AuthResult?
    suspend fun refreshSession(): AuthSession?
    suspend fun currentAccessToken(): String?
    suspend fun signOut()

    companion object {
        const val COOKBOOK_AUTH_SCHEME = "cookbook"
        const val COOKBOOK_AUTH_HOST = "auth"
        const val COOKBOOK_AUTH_PATH = "/callback"
        const val COOKBOOK_AUTH_REDIRECT_URI = "$COOKBOOK_AUTH_SCHEME://$COOKBOOK_AUTH_HOST$COOKBOOK_AUTH_PATH"
    }
}
