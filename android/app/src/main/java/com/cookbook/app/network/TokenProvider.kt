package com.cookbook.app.network

/**
 * Provides the active Supabase access token and refreshes expired tokens on demand.
 */
interface TokenProvider {
    suspend fun currentAccessToken(): String?
    suspend fun refreshAccessToken(): String?
}
