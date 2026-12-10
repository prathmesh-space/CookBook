package com.cookbook.app.auth

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.FlowType
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.Google
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.auth.user.UserSession
import io.github.jan.supabase.createSupabaseClient
import io.ktor.http.Url
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

class SupabaseAuthGateway(
    supabaseUrl: String,
    supabaseAnonKey: String,
    private val sessionStore: EncryptedSessionStore,
) : AuthGateway {

    private val supabase: SupabaseClient = createSupabaseClient(
        supabaseUrl = supabaseUrl,
        supabaseKey = supabaseAnonKey,
    ) {
        install(Auth) {
            flowType = FlowType.PKCE
            scheme = AuthGateway.COOKBOOK_AUTH_SCHEME
            host = AuthGateway.COOKBOOK_AUTH_HOST
        }
    }

    override suspend fun restoreSession(): AuthSession? {
        val persisted = sessionStore.load() ?: return null
        return try {
            supabase.auth.importSession(
                UserSession(
                    accessToken = persisted.accessToken,
                    refreshToken = persisted.refreshToken,
                    expiresIn = 3600L,
                    tokenType = "bearer",
                    user = null,
                ),
            )
            val current = supabase.auth.currentSessionOrNull()
            if (current != null) {
                toAuthSession(current, fallback = persisted).also { sessionStore.save(it) }
            } else {
                persisted
            }
        } catch (_: Throwable) {
            persisted
        }
    }

    override suspend fun signInWithEmail(email: String, password: String): AuthResult {
        return try {
            supabase.auth.signInWith(Email) {
                this.email = email
                this.password = password
            }
            val session = supabase.auth.currentSessionOrNull()
                ?: return AuthResult.Error("Sign in succeeded, but no session was returned.")
            val authSession = toAuthSession(session)
            sessionStore.save(authSession)
            AuthResult.Success(authSession)
        } catch (t: Throwable) {
            AuthResult.Error(t.message ?: "Unable to sign in right now.")
        }
    }

    override suspend fun signUpWithEmail(
        email: String,
        password: String,
        displayName: String?,
    ): AuthResult {
        return try {
            supabase.auth.signUpWith(Email) {
                this.email = email
                this.password = password
                if (!displayName.isNullOrBlank()) {
                    data = buildJsonObject {
                        put("display_name", displayName)
                    }
                }
            }
            val session = supabase.auth.currentSessionOrNull()
            if (session != null) {
                val authSession = toAuthSession(session)
                sessionStore.save(authSession)
                AuthResult.Success(authSession)
            } else {
                AuthResult.EmailConfirmationPending(
                    "Check your email to confirm your account, then sign in.",
                )
            }
        } catch (t: Throwable) {
            AuthResult.Error(t.message ?: "Unable to create account right now.")
        }
    }

    override suspend fun buildGoogleOAuthUrl(redirectUrl: String): String {
        return supabase.auth.getOAuthUrl(
            provider = Google,
            redirectUrl = redirectUrl,
        )
    }

    override suspend fun handleDeepLink(uri: String): AuthResult? {
        if (!uri.startsWith(AuthGateway.COOKBOOK_AUTH_REDIRECT_URI)) return null
        val parsed = runCatching { Url(uri) }.getOrNull() ?: return AuthResult.Error("Invalid auth callback URL.")
        val errorDesc = parsed.parameters["error_description"] ?: parsed.parameters["error"]
        if (!errorDesc.isNullOrBlank()) {
            return AuthResult.Error(errorDesc)
        }
        val code = parsed.parameters["code"]
            ?: return AuthResult.Error("Missing authorization code in callback.")
        return try {
            supabase.auth.exchangeCodeForSession(code)
            val session = supabase.auth.currentSessionOrNull()
                ?: return AuthResult.Error("OAuth completed, but no session was returned.")
            val authSession = toAuthSession(session)
            sessionStore.save(authSession)
            AuthResult.Success(authSession)
        } catch (t: Throwable) {
            AuthResult.Error(t.message ?: "Unable to complete Google sign-in.")
        }
    }

    override suspend fun refreshSession(): AuthSession? {
        return try {
            supabase.auth.refreshCurrentSession()
            val refreshed = supabase.auth.currentSessionOrNull() ?: return null
            toAuthSession(refreshed, fallback = sessionStore.load()).also { sessionStore.save(it) }
        } catch (_: Throwable) {
            null
        }
    }

    override suspend fun currentAccessToken(): String? {
        return supabase.auth.currentAccessTokenOrNull() ?: sessionStore.load()?.accessToken
    }

    override suspend fun signOut() {
        runCatching { supabase.auth.signOut() }
        sessionStore.clear()
    }

    private fun toAuthSession(
        session: UserSession,
        fallback: AuthSession? = null,
    ): AuthSession {
        val user = session.user
        val metadata = user?.userMetadata
        val displayName = metadata?.get("display_name")?.jsonPrimitive?.contentOrNull
            ?: metadata?.get("full_name")?.jsonPrimitive?.contentOrNull
            ?: metadata?.get("name")?.jsonPrimitive?.contentOrNull
            ?: fallback?.displayName
        val username = metadata?.get("username")?.jsonPrimitive?.contentOrNull
            ?: fallback?.username
        val avatarUrl = metadata?.get("avatar_url")?.jsonPrimitive?.contentOrNull
            ?: fallback?.avatarUrl

        return AuthSession(
            accessToken = session.accessToken,
            refreshToken = session.refreshToken,
            expiresAtEpochSeconds = session.expiresAt.epochSeconds,
            userId = user?.id ?: fallback?.userId.orEmpty(),
            email = user?.email ?: fallback?.email,
            displayName = displayName,
            username = username,
            avatarUrl = avatarUrl,
        )
    }
}
