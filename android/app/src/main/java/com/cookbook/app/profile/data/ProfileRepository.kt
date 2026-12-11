package com.cookbook.app.profile.data

import com.cookbook.app.cookbook.media.CoverImageProcessor
import com.cookbook.app.profile.domain.ProfileUpdateRequest
import com.cookbook.app.profile.domain.PublicProfile
import com.cookbook.app.profile.domain.UserProfile
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.forms.formData
import io.ktor.client.request.forms.submitFormWithBinaryData
import io.ktor.client.request.get
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.Headers
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import kotlinx.serialization.Serializable

interface ProfileRepository {
    suspend fun getOwnProfile(): Result<UserProfile>
    suspend fun getPublicProfileByUsername(username: String): Result<PublicProfile>
    suspend fun updateProfile(request: ProfileUpdateRequest): Result<UserProfile>
    suspend fun setTopRecipePinned(recipeId: String, pinned: Boolean): Result<UserProfile>
    suspend fun uploadCompressedAvatar(uriString: String): Result<UserProfile>
}

@Serializable
private data class UserProfileEnvelope(val profile: UserProfile)

@Serializable
private data class PublicProfileEnvelope(val profile: PublicProfile)

@Serializable
private data class TopRecipePinBody(val recipeId: String)

@Serializable
private data class AvatarUploadResponse(val avatarUrl: String)

class HttpProfileRepository(
    private val httpClient: HttpClient,
    private val coverImageProcessor: CoverImageProcessor,
) : ProfileRepository {

    override suspend fun getOwnProfile(): Result<UserProfile> = runCatching {
        val response = httpClient.get("api/profile")
        if (!response.status.isSuccess()) {
            error("Could not load profile (${response.status.value}).")
        }
        response.body<UserProfileEnvelope>().profile
    }

    override suspend fun getPublicProfileByUsername(username: String): Result<PublicProfile> = runCatching {
        val cleaned = username.trim().removePrefix("@")
        val response = httpClient.get("api/u/$cleaned")
        if (!response.status.isSuccess()) {
            error("Profile @$cleaned not found (${response.status.value}).")
        }
        response.body<PublicProfileEnvelope>().profile
    }

    override suspend fun updateProfile(request: ProfileUpdateRequest): Result<UserProfile> = runCatching {
        val response = httpClient.patch("api/profile") {
            contentType(ContentType.Application.Json)
            setBody(request)
        }
        if (!response.status.isSuccess()) {
            error("Could not update profile (${response.status.value}).")
        }
        response.body<UserProfileEnvelope>().profile
    }

    override suspend fun setTopRecipePinned(recipeId: String, pinned: Boolean): Result<UserProfile> = runCatching {
        val response = if (pinned) {
            httpClient.post("api/profile/top-recipes") {
                contentType(ContentType.Application.Json)
                setBody(TopRecipePinBody(recipeId))
            }
        } else {
            httpClient.delete("api/profile/top-recipes") {
                contentType(ContentType.Application.Json)
                setBody(TopRecipePinBody(recipeId))
            }
        }
        if (!response.status.isSuccess()) {
            error("Could not update Top 3 pins (${response.status.value}).")
        }
        response.body<UserProfileEnvelope>().profile
    }

    override suspend fun uploadCompressedAvatar(uriString: String): Result<UserProfile> = runCatching {
        val compressed = coverImageProcessor.processUri(uriString).getOrThrow()
        val uploadResponse = httpClient.submitFormWithBinaryData(
            url = "api/profile/avatar",
            formData = formData {
                append(
                    key = "file",
                    value = compressed.bytes,
                    headers = Headers.build {
                        append(HttpHeaders.ContentType, compressed.contentType)
                        append(HttpHeaders.ContentDisposition, "filename=\"${compressed.fileName}\"")
                    },
                )
            },
        )
        if (!uploadResponse.status.isSuccess()) {
            error("Avatar upload failed (${uploadResponse.status.value}).")
        }
        val avatarUrl = uploadResponse.body<AvatarUploadResponse>().avatarUrl
        updateProfile(ProfileUpdateRequest(avatarUrl = avatarUrl)).getOrThrow()
    }
}
