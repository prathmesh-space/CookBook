package com.cookbook.app.cookbook.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cookbook.app.cookbook.data.CookbookRepository
import com.cookbook.app.cookbook.domain.Recipe
import com.cookbook.app.cookbook.domain.RecipeAuthorDraft
import com.cookbook.app.cookbook.domain.RecipeAuthorRequest
import com.cookbook.app.cookbook.domain.RecipeIngredient
import com.cookbook.app.cookbook.domain.RecipeInstructionInput
import com.cookbook.app.cookbook.domain.toEditDraft
import com.cookbook.app.cookbook.domain.toVariationDraft
import com.cookbook.app.navigation.SharedRecipeInput
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.net.URI

enum class RecipeAuthorMode {
    CreateCustom,
    EditExisting,
    CreateVariation,
    ImportRecipe,
}

enum class ImportInputMode {
    Url,
    Text,
}

data class IngredientDraftRow(
    val name: String = "",
    val amountText: String = "",
    val unit: String = "",
)

data class RecipeAuthoringUiState(
    val isOpen: Boolean = false,
    val mode: RecipeAuthorMode = RecipeAuthorMode.CreateCustom,
    val editingRecipeId: String? = null,
    val sourceRecipeId: String? = null,
    val adaptedFromTitle: String? = null,
    val importInputMode: ImportInputMode = ImportInputMode.Url,
    val importUrlInput: String = "",
    val importTextInput: String = "",
    val hasImportedDraft: Boolean = false,
    val isImporting: Boolean = false,
    val title: String = "",
    val summary: String = "",
    val servingsText: String = "2",
    val prepMinutesText: String = "",
    val cookMinutesText: String = "",
    val cuisinesText: String = "",
    val mealSlots: Set<String> = emptySet(),
    val dietTagsText: String = "",
    val imageUrl: String = "",
    val sourceUrl: String = "",
    val ingredients: List<IngredientDraftRow> = listOf(IngredientDraftRow()),
    val instructions: List<String> = listOf(""),
    val isUploadingImage: Boolean = false,
    val isSubmitting: Boolean = false,
    val fieldErrors: Map<String, String> = emptyMap(),
    val errorMessage: String? = null,
    val savedRecipe: Recipe? = null,
)

class RecipeAuthoringViewModel(
    private val repository: CookbookRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(RecipeAuthoringUiState())
    val state: StateFlow<RecipeAuthoringUiState> = _state.asStateFlow()

    fun startCreate() {
        _state.value = RecipeAuthoringUiState(
            isOpen = true,
            mode = RecipeAuthorMode.CreateCustom,
            servingsText = "2",
            ingredients = listOf(IngredientDraftRow()),
            instructions = listOf(""),
        )
    }

    fun startEdit(recipe: Recipe) {
        val draft = recipe.toEditDraft()
        _state.value = draft.toUiState(
            mode = RecipeAuthorMode.EditExisting,
            editingRecipeId = recipe.id,
            adaptedFromTitle = recipe.adaptedFrom?.title,
        )
    }

    fun startVariation(sourceRecipe: Recipe) {
        val draft = sourceRecipe.toVariationDraft()
        _state.value = draft.toUiState(
            mode = RecipeAuthorMode.CreateVariation,
            editingRecipeId = null,
            adaptedFromTitle = if (sourceRecipe.isPublic) sourceRecipe.title else null,
        )
    }

    fun startImport(sharedInput: SharedRecipeInput? = null) {
        when (sharedInput) {
            is SharedRecipeInput.Url -> {
                _state.value = RecipeAuthoringUiState(
                    isOpen = true,
                    mode = RecipeAuthorMode.ImportRecipe,
                    importInputMode = ImportInputMode.Url,
                    importUrlInput = sharedInput.url,
                    hasImportedDraft = false,
                )
                runImport()
            }
            is SharedRecipeInput.Text -> {
                _state.value = RecipeAuthoringUiState(
                    isOpen = true,
                    mode = RecipeAuthorMode.ImportRecipe,
                    importInputMode = ImportInputMode.Text,
                    importTextInput = sharedInput.text,
                    sourceUrl = sharedInput.sourceUrl.orEmpty(),
                    hasImportedDraft = false,
                )
                runImport()
            }
            null -> {
                _state.value = RecipeAuthoringUiState(
                    isOpen = true,
                    mode = RecipeAuthorMode.ImportRecipe,
                    importInputMode = ImportInputMode.Url,
                    hasImportedDraft = false,
                )
            }
        }
    }

    fun close() {
        _state.value = RecipeAuthoringUiState()
    }

    fun setImportInputMode(mode: ImportInputMode) {
        _state.value = _state.value.copy(
            importInputMode = mode,
            errorMessage = null,
            fieldErrors = emptyMap(),
        )
    }

    fun updateImportUrl(value: String) {
        _state.value = _state.value.copy(importUrlInput = value, errorMessage = null)
    }

    fun updateImportText(value: String) {
        _state.value = _state.value.copy(importTextInput = value, errorMessage = null)
    }

    fun runImport() {
        val current = _state.value
        if (current.isImporting) return

        when (current.importInputMode) {
            ImportInputMode.Url -> {
                val url = current.importUrlInput.trim()
                if (!isSafeHttpUrl(url)) {
                    _state.value = current.copy(
                        errorMessage = "Enter a valid http(s) recipe URL to import.",
                    )
                    return
                }
                viewModelScope.launch {
                    _state.value = _state.value.copy(isImporting = true, errorMessage = null)
                    val result = repository.importRecipeFromUrl(url)
                    applyImportResult(result.map { it.draft })
                }
            }
            ImportInputMode.Text -> {
                val text = current.importTextInput.trim()
                if (text.length < 10) {
                    _state.value = current.copy(
                        errorMessage = "Paste at least a few lines of recipe text.",
                    )
                    return
                }
                val optionalSourceUrl = current.sourceUrl.trim().takeIf { isSafeHttpUrl(it) }
                viewModelScope.launch {
                    _state.value = _state.value.copy(isImporting = true, errorMessage = null)
                    val result = repository.importRecipeFromText(text, optionalSourceUrl)
                    applyImportResult(result.map { it.draft })
                }
            }
        }
    }

    private fun applyImportResult(result: Result<RecipeAuthorDraft>) {
        result.fold(
            onSuccess = { draft ->
                val current = _state.value
                _state.value = draft.toUiState(
                    mode = RecipeAuthorMode.ImportRecipe,
                    editingRecipeId = null,
                    adaptedFromTitle = null,
                ).copy(
                    importInputMode = current.importInputMode,
                    importUrlInput = current.importUrlInput,
                    importTextInput = current.importTextInput,
                    hasImportedDraft = true,
                    isImporting = false,
                )
            },
            onFailure = { err ->
                _state.value = _state.value.copy(
                    isImporting = false,
                    errorMessage = err.message ?: "Unable to import recipe right now.",
                )
            },
        )
    }

    fun updateTitle(value: String) {
        _state.value = _state.value.copy(
            title = value,
            fieldErrors = _state.value.fieldErrors - "title",
            errorMessage = null,
        )
    }

    fun updateSummary(value: String) {
        _state.value = _state.value.copy(
            summary = value,
            fieldErrors = _state.value.fieldErrors - "summary",
        )
    }

    fun updateServings(value: String) {
        _state.value = _state.value.copy(
            servingsText = value,
            fieldErrors = _state.value.fieldErrors - "servings",
        )
    }

    fun updatePrepMinutes(value: String) {
        _state.value = _state.value.copy(
            prepMinutesText = value,
            fieldErrors = _state.value.fieldErrors - "prepMinutes",
        )
    }

    fun updateCookMinutes(value: String) {
        _state.value = _state.value.copy(
            cookMinutesText = value,
            fieldErrors = _state.value.fieldErrors - "cookMinutes",
        )
    }

    fun updateCuisines(value: String) {
        _state.value = _state.value.copy(cuisinesText = value)
    }

    fun toggleMealSlot(slot: String) {
        val next = _state.value.mealSlots.toMutableSet()
        if (!next.add(slot)) next.remove(slot)
        _state.value = _state.value.copy(mealSlots = next)
    }

    fun updateDietTags(value: String) {
        _state.value = _state.value.copy(dietTagsText = value)
    }

    fun updateImageUrl(value: String) {
        _state.value = _state.value.copy(
            imageUrl = value,
            fieldErrors = _state.value.fieldErrors - "imageUrl",
        )
    }

    fun updateSourceUrl(value: String) {
        _state.value = _state.value.copy(
            sourceUrl = value,
            fieldErrors = _state.value.fieldErrors - "sourceUrl",
        )
    }

    fun updateIngredient(index: Int, name: String? = null, amountText: String? = null, unit: String? = null) {
        val updated = _state.value.ingredients.toMutableList()
        if (index !in updated.indices) return
        val current = updated[index]
        updated[index] = current.copy(
            name = name ?: current.name,
            amountText = amountText ?: current.amountText,
            unit = unit ?: current.unit,
        )
        _state.value = _state.value.copy(
            ingredients = updated,
            fieldErrors = _state.value.fieldErrors - "ingredients",
        )
    }

    fun addIngredientRow() {
        _state.value = _state.value.copy(
            ingredients = _state.value.ingredients + IngredientDraftRow(),
        )
    }

    fun removeIngredientRow(index: Int) {
        val current = _state.value.ingredients
        if (current.size <= 1 || index !in current.indices) return
        _state.value = _state.value.copy(
            ingredients = current.filterIndexed { i, _ -> i != index },
        )
    }

    fun updateInstruction(index: Int, text: String) {
        val updated = _state.value.instructions.toMutableList()
        if (index !in updated.indices) return
        updated[index] = text
        _state.value = _state.value.copy(
            instructions = updated,
            fieldErrors = _state.value.fieldErrors - "instructions",
        )
    }

    fun addInstructionStep() {
        _state.value = _state.value.copy(
            instructions = _state.value.instructions + "",
        )
    }

    fun removeInstructionStep(index: Int) {
        val current = _state.value.instructions
        if (current.size <= 1 || index !in current.indices) return
        _state.value = _state.value.copy(
            instructions = current.filterIndexed { i, _ -> i != index },
        )
    }

    fun uploadCoverImage(uriString: String) {
        if (_state.value.isUploadingImage) return
        viewModelScope.launch {
            _state.value = _state.value.copy(isUploadingImage = true, errorMessage = null)
            val result = repository.uploadCoverImage(uriString)
            result.fold(
                onSuccess = { uploadedUrl ->
                    _state.value = _state.value.copy(
                        isUploadingImage = false,
                        imageUrl = uploadedUrl,
                        fieldErrors = _state.value.fieldErrors - "imageUrl",
                    )
                },
                onFailure = { err ->
                    _state.value = _state.value.copy(
                        isUploadingImage = false,
                        errorMessage = err.message ?: "Unable to upload cover image.",
                    )
                },
            )
        }
    }

    fun submit(onSuccess: ((Recipe) -> Unit)? = null) {
        val current = _state.value
        if (current.isSubmitting) return

        val validation = validateAndBuildRequest(current)
        if (validation.errors.isNotEmpty() || validation.request == null) {
            _state.value = current.copy(
                fieldErrors = validation.errors,
                errorMessage = "Please fix the highlighted Recipe fields.",
            )
            return
        }

        viewModelScope.launch {
            _state.value = _state.value.copy(
                isSubmitting = true,
                fieldErrors = emptyMap(),
                errorMessage = null,
            )

            val result = when (current.mode) {
                RecipeAuthorMode.EditExisting -> {
                    val id = current.editingRecipeId ?: error("Missing recipe id for edit.")
                    repository.updateRecipe(id, validation.request)
                }
                RecipeAuthorMode.CreateCustom,
                RecipeAuthorMode.CreateVariation,
                RecipeAuthorMode.ImportRecipe -> {
                    repository.createRecipe(validation.request)
                }
            }

            result.fold(
                onSuccess = { saved ->
                    _state.value = _state.value.copy(
                        isSubmitting = false,
                        savedRecipe = saved,
                        errorMessage = null,
                    )
                    onSuccess?.invoke(saved)
                },
                onFailure = { err ->
                    _state.value = _state.value.copy(
                        isSubmitting = false,
                        errorMessage = err.message ?: "Unable to save Recipe. Check your connection.",
                    )
                },
            )
        }
    }

    private data class ValidationResult(
        val request: RecipeAuthorRequest?,
        val errors: Map<String, String>,
    )

    private fun validateAndBuildRequest(state: RecipeAuthoringUiState): ValidationResult {
        val errors = mutableMapOf<String, String>()

        val title = state.title.trim()
        if (title.length < 2) {
            errors["title"] = "Title must be at least 2 characters."
        } else if (title.length > 120) {
            errors["title"] = "Title must be 120 characters or fewer."
        }

        val summary = state.summary.trim()
        if (summary.length > 500) {
            errors["summary"] = "Summary must be 500 characters or fewer."
        }

        val servings = state.servingsText.trim().toIntOrNull()
        if (servings == null || servings < 1 || servings > 100) {
            errors["servings"] = "Servings must be a whole number between 1 and 100."
        }

        val prepMinutes = parseOptionalMinutes(state.prepMinutesText, "prepMinutes", errors)
        val cookMinutes = parseOptionalMinutes(state.cookMinutesText, "cookMinutes", errors)

        val imageUrl = state.imageUrl.trim().takeIf { it.isNotEmpty() }
        if (imageUrl != null && !isSafeRecipeImageUrl(imageUrl)) {
            errors["imageUrl"] = "Cover image URL must be an uploaded image or valid http(s) URL."
        }

        val sourceUrl = state.sourceUrl.trim().takeIf { it.isNotEmpty() }
        if (sourceUrl != null && !isSafeHttpUrl(sourceUrl)) {
            errors["sourceUrl"] = "Source URL must be a valid http(s) URL."
        }

        val parsedIngredients = mutableListOf<RecipeIngredient>()
        for (row in state.ingredients) {
            val name = row.name.trim()
            val amount = row.amountText.trim().toDoubleOrNull()
            val unit = row.unit.trim()
            if (name.isEmpty() && row.amountText.trim().isEmpty()) continue
            if (name.isEmpty() || amount == null || amount <= 0.0 || !amount.isFinite()) {
                errors["ingredients"] = "Each ingredient needs a name and amount greater than 0."
                break
            }
            parsedIngredients.add(RecipeIngredient(name = name, amount = amount, unit = unit))
        }
        if (parsedIngredients.isEmpty() && !errors.containsKey("ingredients")) {
            errors["ingredients"] = "Add at least one ingredient."
        }

        val parsedInstructions = state.instructions
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .map { RecipeInstructionInput(text = it) }
        if (parsedInstructions.isEmpty()) {
            errors["instructions"] = "Add at least one cooking step."
        } else if (parsedInstructions.any { it.text.length > 1000 }) {
            errors["instructions"] = "Each step must be 1000 characters or fewer."
        }

        if (errors.isNotEmpty() || servings == null) {
            return ValidationResult(request = null, errors = errors)
        }

        val sourceValue = when (state.mode) {
            RecipeAuthorMode.CreateCustom,
            RecipeAuthorMode.CreateVariation -> "custom"
            RecipeAuthorMode.ImportRecipe -> "imported"
            RecipeAuthorMode.EditExisting -> null
        }

        val request = RecipeAuthorRequest(
            title = title,
            summary = summary,
            cuisines = splitCommaTags(state.cuisinesText),
            mealSlots = state.mealSlots.toList(),
            dietTags = splitCommaTags(state.dietTagsText),
            servings = servings,
            prepMinutes = prepMinutes,
            cookMinutes = cookMinutes,
            imageUrl = imageUrl,
            source = sourceValue,
            sourceRecipeId = state.sourceRecipeId,
            sourceUrl = sourceUrl,
            ingredients = parsedIngredients,
            instructions = parsedInstructions,
        )
        return ValidationResult(request = request, errors = emptyMap())
    }

    private fun parseOptionalMinutes(
        raw: String,
        fieldKey: String,
        errors: MutableMap<String, String>,
    ): Int? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val parsed = trimmed.toIntOrNull()
        if (parsed == null || parsed < 0 || parsed > 1440) {
            errors[fieldKey] = "Minutes must be between 0 and 1440."
            return null
        }
        return parsed
    }

    private fun splitCommaTags(raw: String): List<String> =
        raw.split(',').map { it.trim() }.filter { it.isNotEmpty() }.distinct()

    private fun isSafeHttpUrl(value: String): Boolean {
        if (value.any { it.isWhitespace() || it.code < 0x20 }) return false
        val uri = runCatching { URI(value) }.getOrNull() ?: return false
        val scheme = uri.scheme?.lowercase() ?: return false
        return (scheme == "http" || scheme == "https") && !uri.host.isNullOrBlank()
    }

    private fun isSafeRecipeImageUrl(value: String): Boolean {
        if (value.any { it.isWhitespace() || it.code < 0x20 }) return false
        if (value.startsWith("/")) {
            if (value.startsWith("//") || value.includesDotDot()) return false
            return value.startsWith("/images/recipes/") || value.startsWith("/api/recipe-images/")
        }
        return isSafeHttpUrl(value)
    }

    private fun String.includesDotDot(): Boolean = contains("..")

    private fun RecipeAuthorDraft.toUiState(
        mode: RecipeAuthorMode,
        editingRecipeId: String?,
        adaptedFromTitle: String?,
    ): RecipeAuthoringUiState {
        return RecipeAuthoringUiState(
            isOpen = true,
            mode = mode,
            editingRecipeId = editingRecipeId,
            sourceRecipeId = sourceRecipeId,
            adaptedFromTitle = adaptedFromTitle,
            title = title,
            summary = summary,
            servingsText = servings.coerceAtLeast(1).toString(),
            prepMinutesText = prepMinutes?.toString().orEmpty(),
            cookMinutesText = cookMinutes?.toString().orEmpty(),
            cuisinesText = cuisines.joinToString(", "),
            mealSlots = mealSlots.toSet(),
            dietTagsText = dietTags.joinToString(", "),
            imageUrl = imageUrl.orEmpty(),
            sourceUrl = sourceUrl.orEmpty(),
            ingredients = if (ingredients.isEmpty()) {
                listOf(IngredientDraftRow())
            } else {
                ingredients.map {
                    IngredientDraftRow(
                        name = it.name,
                        amountText = formatAmount(it.amount),
                        unit = it.unit,
                    )
                }
            },
            instructions = if (instructions.isEmpty()) {
                listOf("")
            } else {
                instructions.sortedBy { it.stepNumber }.map { it.text }
            },
        )
    }

    private fun formatAmount(amount: Double): String {
        val asLong = amount.toLong()
        return if (amount == asLong.toDouble()) asLong.toString() else amount.toString()
    }
}
