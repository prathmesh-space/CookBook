package com.cookbook.app.profile.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.profile.data.ProfileRepository
import com.cookbook.app.profile.domain.ProfileUpdateRequest
import com.cookbook.app.profile.domain.PublicProfile
import com.cookbook.app.profile.domain.SocialLinks
import com.cookbook.app.profile.domain.UserProfile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ProfileUiState(
    val ownProfile: UserProfile? = null,
    val publicProfile: PublicProfile? = null,
    val isOwner: Boolean = false,
    val isLoading: Boolean = false,
    val isSaving: Boolean = false,
    val isUploadingAvatar: Boolean = false,
    val isEditing: Boolean = false,
    val editDisplayName: String = "",
    val editUsername: String = "",
    val editBio: String = "",
    val editWebsite: String = "",
    val editInstagram: String = "",
    val editYoutube: String = "",
    val editTiktok: String = "",
    val errorMessage: String? = null,
)

class ProfileViewModel(
    private val repository: ProfileRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ProfileUiState())
    val uiState: StateFlow<ProfileUiState> = _uiState.asStateFlow()

    fun loadOwnProfile() {
        _uiState.update { it.copy(isLoading = true, errorMessage = null) }
        viewModelScope.launch {
            repository.getOwnProfile().fold(
                onSuccess = { own ->
                    val username = own.username?.takeIf { it.isNotBlank() }
                    val public = if (username != null) {
                        repository.getPublicProfileByUsername(username).getOrNull()
                    } else {
                        null
                    }
                    _uiState.update {
                        it.copy(
                            ownProfile = own,
                            publicProfile = public,
                            isOwner = true,
                            isLoading = false,
                            errorMessage = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = error.message ?: "Unable to load profile.",
                        )
                    }
                },
            )
        }
    }

    fun loadPublicProfile(username: String, isSignedIn: Boolean) {
        val cleaned = username.trim().removePrefix("@")
        if (cleaned.isBlank()) return
        _uiState.update { it.copy(isLoading = true, errorMessage = null, isEditing = false) }
        viewModelScope.launch {
            val own = if (isSignedIn) repository.getOwnProfile().getOrNull() else null
            repository.getPublicProfileByUsername(cleaned).fold(
                onSuccess = { public ->
                    val ownerMatch = own != null && (
                        own.id == public.id ||
                            own.username?.equals(public.username, ignoreCase = true) == true
                        )
                    _uiState.update {
                        it.copy(
                            ownProfile = own ?: it.ownProfile,
                            publicProfile = public,
                            isOwner = ownerMatch,
                            isLoading = false,
                            errorMessage = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = error.message ?: "Unable to load @$cleaned.",
                        )
                    }
                },
            )
        }
    }

    fun startEditing() {
        val own = _uiState.value.ownProfile
        val public = _uiState.value.publicProfile
        val links = own?.socialLinks ?: public?.socialLinks ?: SocialLinks()
        _uiState.update {
            it.copy(
                isEditing = true,
                editDisplayName = own?.displayName ?: public?.displayName.orEmpty(),
                editUsername = own?.username ?: public?.username.orEmpty(),
                editBio = own?.bio ?: public?.bio.orEmpty(),
                editWebsite = links.website.orEmpty(),
                editInstagram = links.instagram.orEmpty(),
                editYoutube = links.youtube.orEmpty(),
                editTiktok = links.tiktok.orEmpty(),
                errorMessage = null,
            )
        }
    }

    fun cancelEditing() {
        _uiState.update { it.copy(isEditing = false, errorMessage = null) }
    }

    fun updateEditDisplayName(value: String) {
        _uiState.update { it.copy(editDisplayName = value) }
    }

    fun updateEditUsername(value: String) {
        _uiState.update { it.copy(editUsername = value) }
    }

    fun updateEditBio(value: String) {
        _uiState.update { it.copy(editBio = value) }
    }

    fun updateEditWebsite(value: String) {
        _uiState.update { it.copy(editWebsite = value) }
    }

    fun updateEditInstagram(value: String) {
        _uiState.update { it.copy(editInstagram = value) }
    }

    fun updateEditYoutube(value: String) {
        _uiState.update { it.copy(editYoutube = value) }
    }

    fun updateEditTiktok(value: String) {
        _uiState.update { it.copy(editTiktok = value) }
    }

    fun saveProfileEdits() {
        val snapshot = _uiState.value
        if (snapshot.isSaving) return
        _uiState.update { it.copy(isSaving = true, errorMessage = null) }
        viewModelScope.launch {
            val request = ProfileUpdateRequest(
                displayName = snapshot.editDisplayName.trim().takeIf { it.isNotEmpty() },
                username = snapshot.editUsername.trim().removePrefix("@").takeIf { it.isNotEmpty() },
                bio = snapshot.editBio.trim().takeIf { it.isNotEmpty() },
                socialLinks = SocialLinks(
                    website = snapshot.editWebsite.trim().takeIf { it.isNotEmpty() },
                    instagram = snapshot.editInstagram.trim().takeIf { it.isNotEmpty() },
                    youtube = snapshot.editYoutube.trim().takeIf { it.isNotEmpty() },
                    tiktok = snapshot.editTiktok.trim().takeIf { it.isNotEmpty() },
                ),
            )
            repository.updateProfile(request).fold(
                onSuccess = { updated ->
                    val public = updated.username?.takeIf { it.isNotBlank() }?.let {
                        repository.getPublicProfileByUsername(it).getOrNull()
                    }
                    _uiState.update {
                        it.copy(
                            ownProfile = updated,
                            publicProfile = public ?: it.publicProfile,
                            isSaving = false,
                            isEditing = false,
                            errorMessage = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isSaving = false,
                            errorMessage = error.message ?: "Could not save profile changes.",
                        )
                    }
                },
            )
        }
    }

    fun toggleTopPin(recipeId: String) {
        val currentPinned = _uiState.value.ownProfile?.topRecipeIds
            ?: _uiState.value.publicProfile?.topRecipes?.map { it.id }
            ?: emptyList()
        val isPinned = recipeId in currentPinned
        if (!isPinned && currentPinned.size >= 3) {
            _uiState.update {
                it.copy(errorMessage = "You can pin up to 3 Top Recipes. Unpin one first.")
            }
            return
        }
        viewModelScope.launch {
            repository.setTopRecipePinned(recipeId, pinned = !isPinned).fold(
                onSuccess = { updated ->
                    val public = updated.username?.takeIf { it.isNotBlank() }?.let {
                        repository.getPublicProfileByUsername(it).getOrNull()
                    }
                    _uiState.update {
                        it.copy(
                            ownProfile = updated,
                            publicProfile = public ?: it.publicProfile,
                            errorMessage = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(errorMessage = error.message ?: "Could not update Top 3 pins.")
                    }
                },
            )
        }
    }

    fun uploadAvatar(uriString: String) {
        if (_uiState.value.isUploadingAvatar) return
        _uiState.update { it.copy(isUploadingAvatar = true, errorMessage = null) }
        viewModelScope.launch {
            repository.uploadCompressedAvatar(uriString).fold(
                onSuccess = { updated ->
                    val public = updated.username?.takeIf { it.isNotBlank() }?.let {
                        repository.getPublicProfileByUsername(it).getOrNull()
                    }
                    _uiState.update {
                        it.copy(
                            ownProfile = updated,
                            publicProfile = public ?: it.publicProfile,
                            isUploadingAvatar = false,
                            errorMessage = null,
                        )
                    }
                },
                onFailure = { error ->
                    _uiState.update {
                        it.copy(
                            isUploadingAvatar = false,
                            errorMessage = error.message ?: "Could not upload avatar.",
                        )
                    }
                },
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }
}
