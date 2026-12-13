package com.cookbook.app.auth

import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AuthStateControllerTest {

    @Test
    fun initializeRestoresPersistedSessionIntoSignedInState() = runTest {
        val session = sampleSession()
        val gateway = FakeAuthGateway(initialSession = session)
        val controller = AuthStateController(gateway)

        controller.initialize()

        assertEquals(AuthUiState.SignedIn(session), controller.uiState.value)
    }

    @Test
    fun initializeTransitionsToSignedOutWhenNoSessionExists() = runTest {
        val gateway = FakeAuthGateway(initialSession = null)
        val controller = AuthStateController(gateway)

        controller.initialize()

        assertEquals(AuthUiState.SignedOut(), controller.uiState.value)
    }

    @Test
    fun signInWithEmailTransitionsToSignedInOnSuccess() = runTest {
        val session = sampleSession()
        val gateway = FakeAuthGateway(
            initialSession = null,
            emailSignInResult = AuthResult.Success(session),
        )
        val controller = AuthStateController(gateway)
        controller.initialize()

        controller.signInWithEmail("chef@cookbook.app", "secret123")

        assertEquals(AuthUiState.SignedIn(session), controller.uiState.value)
    }

    @Test
    fun signInWithEmailSurfacesErrorWhenCredentialsRejected() = runTest {
        val gateway = FakeAuthGateway(
            initialSession = null,
            emailSignInResult = AuthResult.Error("Invalid email or password."),
        )
        val controller = AuthStateController(gateway)
        controller.initialize()

        controller.signInWithEmail("chef@cookbook.app", "wrong")

        val state = controller.uiState.value
        assertTrue(state is AuthUiState.SignedOut)
        assertEquals("Invalid email or password.", (state as AuthUiState.SignedOut).errorMessage)
    }

    @Test
    fun handleDeepLinkExchangesPkceCallbackAndSignsIn() = runTest {
        val session = sampleSession()
        val gateway = FakeAuthGateway(
            initialSession = null,
            deepLinkResult = AuthResult.Success(session),
        )
        val controller = AuthStateController(gateway)
        controller.initialize()

        controller.handleDeepLink("cookbook://auth/callback?code=pkce-code-123")

        assertEquals(AuthUiState.SignedIn(session), controller.uiState.value)
    }

    @Test
    fun signOutClearsSessionAndTransitionsToSignedOut() = runTest {
        val gateway = FakeAuthGateway(initialSession = sampleSession())
        var cacheClearCount = 0
        val controller = AuthStateController(
            authGateway = gateway,
            onClearLocalCache = { cacheClearCount++ },
        )
        controller.initialize()

        controller.signOut()

        assertEquals(1, gateway.signOutCount)
        assertEquals(1, cacheClearCount)
        assertEquals(AuthUiState.SignedOut(), controller.uiState.value)
    }

    @Test
    fun onSessionExpiredTransitionsToSignedOutWithPromptAndClearsLocalCache() = runTest {
        val gateway = FakeAuthGateway(initialSession = sampleSession())
        var cacheClearCount = 0
        val controller = AuthStateController(
            authGateway = gateway,
            onClearLocalCache = { cacheClearCount++ },
        )
        controller.initialize()

        controller.onSessionExpired()

        assertEquals(1, gateway.signOutCount)
        assertEquals(1, cacheClearCount)
        val state = controller.uiState.value
        assertTrue(state is AuthUiState.SignedOut)
        assertEquals(
            "Your session expired. Please sign in again.",
            (state as AuthUiState.SignedOut).errorMessage,
        )
    }

    private fun sampleSession() = AuthSession(
        accessToken = "jwt-123",
        refreshToken = "refresh-456",
        expiresAtEpochSeconds = 1_900_000_000L,
        userId = "user-1",
        email = "chef@cookbook.app",
        displayName = "Chef Mae",
        username = "chefmae",
    )

    private class FakeAuthGateway(
        private var initialSession: AuthSession?,
        private val emailSignInResult: AuthResult = AuthResult.Error("Not configured"),
        private val deepLinkResult: AuthResult? = null,
    ) : AuthGateway {
        var signOutCount = 0
            private set

        override suspend fun restoreSession(): AuthSession? = initialSession

        override suspend fun signInWithEmail(email: String, password: String): AuthResult {
            if (emailSignInResult is AuthResult.Success) {
                initialSession = emailSignInResult.session
            }
            return emailSignInResult
        }

        override suspend fun signUpWithEmail(
            email: String,
            password: String,
            displayName: String?,
        ): AuthResult = AuthResult.Error("Not configured")

        override suspend fun buildGoogleOAuthUrl(redirectUrl: String): String =
            "https://example.supabase.co/auth/v1/authorize?provider=google"

        override suspend fun handleDeepLink(uri: String): AuthResult? {
            if (!uri.startsWith("cookbook://auth/callback")) return null
            if (deepLinkResult is AuthResult.Success) {
                initialSession = deepLinkResult.session
            }
            return deepLinkResult
        }

        override suspend fun refreshSession(): AuthSession? = initialSession

        override suspend fun currentAccessToken(): String? = initialSession?.accessToken

        override suspend fun signOut() {
            signOutCount++
            initialSession = null
        }
    }
}
