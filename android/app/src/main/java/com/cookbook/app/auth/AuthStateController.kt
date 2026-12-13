package com.cookbook.app.auth

import com.cookbook.app.network.TokenProvider
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class AuthStateController(
    private val authGateway: AuthGateway,
    private val onClearLocalCache: suspend () -> Unit = {},
) : TokenProvider {

    private val _uiState = MutableStateFlow<AuthUiState>(AuthUiState.Loading)
    val uiState: StateFlow<AuthUiState> = _uiState.asStateFlow()

    suspend fun initialize() {
        val restored = authGateway.restoreSession()
        _uiState.value = if (restored != null) {
            AuthUiState.SignedIn(restored)
        } else {
            AuthUiState.SignedOut()
        }
    }

    suspend fun signInWithEmail(email: String, password: String) {
        val trimmedEmail = email.trim()
        if (trimmedEmail.isEmpty() || password.isEmpty()) {
            _uiState.value = AuthUiState.SignedOut(
                errorMessage = "Please enter both email and password.",
            )
            return
        }
        _uiState.value = AuthUiState.SignedOut(isSubmitting = true)
        applyAuthResult(authGateway.signInWithEmail(trimmedEmail, password))
    }

    suspend fun signUpWithEmail(email: String, password: String, displayName: String?) {
        val trimmedEmail = email.trim()
        if (trimmedEmail.isEmpty() || password.length < 6) {
            _uiState.value = AuthUiState.SignedOut(
                errorMessage = "Enter a valid email and a password of at least 6 characters.",
            )
            return
        }
        _uiState.value = AuthUiState.SignedOut(isSubmitting = true)
        applyAuthResult(
            authGateway.signUpWithEmail(
                email = trimmedEmail,
                password = password,
                displayName = displayName?.trim()?.takeIf { it.isNotEmpty() },
            ),
        )
    }

    suspend fun buildGoogleOAuthUrl(): String =
        authGateway.buildGoogleOAuthUrl(AuthGateway.COOKBOOK_AUTH_REDIRECT_URI)

    suspend fun handleDeepLink(uri: String) {
        val result = authGateway.handleDeepLink(uri) ?: return
        applyAuthResult(result)
    }

    suspend fun signOut() {
        authGateway.signOut()
        onClearLocalCache()
        _uiState.value = AuthUiState.SignedOut()
    }

    suspend fun onSessionExpired() {
        authGateway.signOut()
        onClearLocalCache()
        _uiState.value = AuthUiState.SignedOut(
            errorMessage = "Your session expired. Please sign in again.",
        )
    }

    override suspend fun currentAccessToken(): String? = authGateway.currentAccessToken()

    override suspend fun refreshAccessToken(): String? {
        val refreshed = authGateway.refreshSession() ?: return null
        _uiState.value = AuthUiState.SignedIn(refreshed)
        return refreshed.accessToken
    }

    private fun applyAuthResult(result: AuthResult) {
        _uiState.value = when (result) {
            is AuthResult.Success -> AuthUiState.SignedIn(result.session)
            is AuthResult.EmailConfirmationPending -> AuthUiState.SignedOut(infoMessage = result.message)
            is AuthResult.Error -> AuthUiState.SignedOut(errorMessage = result.message)
        }
    }
}
