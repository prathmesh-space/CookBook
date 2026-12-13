package com.cookbook.app.auth

import kotlinx.serialization.Serializable

@Serializable
data class AuthSession(
    val accessToken: String,
    val refreshToken: String,
    val expiresAtEpochSeconds: Long,
    val userId: String,
    val email: String? = null,
    val displayName: String? = null,
    val username: String? = null,
    val avatarUrl: String? = null,
)

sealed interface AuthResult {
    data class Success(val session: AuthSession) : AuthResult
    data class EmailConfirmationPending(val message: String) : AuthResult
    data class Error(val message: String) : AuthResult
}

sealed interface AuthUiState {
    data object Loading : AuthUiState
    data class SignedOut(
        val errorMessage: String? = null,
        val infoMessage: String? = null,
        val isSubmitting: Boolean = false,
    ) : AuthUiState
    data class SignedIn(val session: AuthSession) : AuthUiState
}
