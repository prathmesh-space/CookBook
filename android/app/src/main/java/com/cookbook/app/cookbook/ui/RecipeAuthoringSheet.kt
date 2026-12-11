package com.cookbook.app.cookbook.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.cookbook.app.planner.ui.BannerNote
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.components.walnutPlaque
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

private val MEAL_SLOT_OPTIONS = listOf("Breakfast", "Lunch", "Dinner", "Snack")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RecipeAuthoringSheet(
    uiState: RecipeAuthoringUiState,
    viewModel: RecipeAuthoringViewModel,
    onCancel: () -> Unit,
    onSaved: (com.cookbook.app.cookbook.domain.Recipe) -> Unit,
    modifier: Modifier = Modifier,
) {
    val typography = LocalPastoralTypography.current
    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            viewModel.uploadCoverImage(uri.toString())
        }
    }

    val headerTitle = when (uiState.mode) {
        RecipeAuthorMode.CreateCustom -> "New Recipe"
        RecipeAuthorMode.EditExisting -> "Edit Recipe"
        RecipeAuthorMode.CreateVariation -> "Create Variation"
        RecipeAuthorMode.ImportRecipe -> "Imported Recipe"
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .scrollRibbon()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                BasicText(text = headerTitle, style = typography.displayTitle)
                if (uiState.adaptedFromTitle != null) {
                    BasicText(
                        text = "Adapted from ${uiState.adaptedFromTitle}",
                        style = typography.bodyMuted,
                    )
                }
            }
            PixelKeycap(
                onClick = onCancel,
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
            ) {
                BasicText(text = "Cancel", style = typography.displayLabel)
            }
        }

        uiState.errorMessage?.let { BannerNote(text = it, isError = true) }

        if (uiState.mode == RecipeAuthorMode.ImportRecipe) {
            PastoralLedgerCard {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    BasicText(
                        text = "Clip from URL or Recipe Text",
                        style = typography.displayLabel,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val urlSelected = uiState.importInputMode == ImportInputMode.Url
                        PixelKeycap(
                            onClick = { viewModel.setImportInputMode(ImportInputMode.Url) },
                            containerColor = if (urlSelected) PastoralColors.Sage else PastoralColors.ParchmentHi,
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            BasicText(
                                text = "From URL",
                                style = typography.displayLabel.copy(
                                    color = if (urlSelected) PastoralColors.ParchmentHi else PastoralColors.Ink,
                                ),
                            )
                        }
                        PixelKeycap(
                            onClick = { viewModel.setImportInputMode(ImportInputMode.Text) },
                            containerColor = if (!urlSelected) PastoralColors.Sage else PastoralColors.ParchmentHi,
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            BasicText(
                                text = "Paste Text",
                                style = typography.displayLabel.copy(
                                    color = if (!urlSelected) PastoralColors.ParchmentHi else PastoralColors.Ink,
                                ),
                            )
                        }
                    }

                    if (uiState.importInputMode == ImportInputMode.Url) {
                        PastoralTextField(
                            value = uiState.importUrlInput,
                            onValueChange = { viewModel.updateImportUrl(it) },
                            placeholder = "https://example.com/recipe",
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    } else {
                        PastoralTextField(
                            value = uiState.importTextInput,
                            onValueChange = { viewModel.updateImportText(it) },
                            placeholder = "Paste ingredients and instructions here...",
                            singleLine = false,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    PixelKeycap(
                        onClick = { viewModel.runImport() },
                        containerColor = PastoralColors.Sage,
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                    ) {
                        BasicText(
                            text = if (uiState.isImporting) "Extracting Recipe..." else "Extract Recipe",
                            style = typography.displayLabel.copy(
                                color = PastoralColors.ParchmentHi,
                                fontWeight = FontWeight.Bold,
                            ),
                        )
                    }
                }
            }
        }

        if (uiState.mode != RecipeAuthorMode.ImportRecipe || uiState.hasImportedDraft) {
            PastoralLedgerCard {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    BasicText(text = "Recipe Details", style = typography.displayTitle)

                    LabeledFieldError(uiState.fieldErrors["title"])
                    PastoralTextField(
                        value = uiState.title,
                        onValueChange = { viewModel.updateTitle(it) },
                        placeholder = "Recipe title (e.g. Roasted Tomato Soup)",
                        modifier = Modifier.fillMaxWidth(),
                    )

                    LabeledFieldError(uiState.fieldErrors["summary"])
                    PastoralTextField(
                        value = uiState.summary,
                        onValueChange = { viewModel.updateSummary(it) },
                        placeholder = "Short summary (optional)",
                        singleLine = false,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            BasicText(text = "Servings", style = typography.bodyMuted)
                            LabeledFieldError(uiState.fieldErrors["servings"])
                            PastoralTextField(
                                value = uiState.servingsText,
                                onValueChange = { viewModel.updateServings(it) },
                                placeholder = "2",
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            BasicText(text = "Prep (min)", style = typography.bodyMuted)
                            LabeledFieldError(uiState.fieldErrors["prepMinutes"])
                            PastoralTextField(
                                value = uiState.prepMinutesText,
                                onValueChange = { viewModel.updatePrepMinutes(it) },
                                placeholder = "15",
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            BasicText(text = "Cook (min)", style = typography.bodyMuted)
                            LabeledFieldError(uiState.fieldErrors["cookMinutes"])
                            PastoralTextField(
                                value = uiState.cookMinutesText,
                                onValueChange = { viewModel.updateCookMinutes(it) },
                                placeholder = "30",
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    BasicText(text = "Meal Slots", style = typography.bodyMuted)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        MEAL_SLOT_OPTIONS.forEach { slot ->
                            val selected = slot in uiState.mealSlots
                            Box(
                                modifier = Modifier
                                    .background(
                                        color = if (selected) PastoralColors.Sage else PastoralColors.ParchmentHi,
                                        shape = RoundedCornerShape(4.dp),
                                    )
                                    .border(1.dp, PastoralColors.Bark, RoundedCornerShape(4.dp))
                                    .clickable { viewModel.toggleMealSlot(slot) }
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                            ) {
                                BasicText(
                                    text = slot,
                                    style = typography.displayLabel.copy(
                                        color = if (selected) PastoralColors.ParchmentHi else PastoralColors.Ink,
                                    ),
                                )
                            }
                        }
                    }

                    PastoralTextField(
                        value = uiState.cuisinesText,
                        onValueChange = { viewModel.updateCuisines(it) },
                        placeholder = "Cuisines (comma-separated, e.g. Italian, Tuscan)",
                        modifier = Modifier.fillMaxWidth(),
                    )

                    PastoralTextField(
                        value = uiState.dietTagsText,
                        onValueChange = { viewModel.updateDietTags(it) },
                        placeholder = "Diet tags (comma-separated, e.g. vegetarian, gluten-free)",
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (uiState.mode == RecipeAuthorMode.ImportRecipe || uiState.sourceUrl.isNotBlank()) {
                        LabeledFieldError(uiState.fieldErrors["sourceUrl"])
                        PastoralTextField(
                            value = uiState.sourceUrl,
                            onValueChange = { viewModel.updateSourceUrl(it) },
                            placeholder = "Source URL (optional)",
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            PastoralLedgerCard {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        BasicText(text = "Cover Photo", style = typography.displayTitle)
                        PixelKeycap(
                            onClick = {
                                photoPickerLauncher.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                                )
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            BasicText(
                                text = if (uiState.isUploadingImage) "Uploading..." else "Choose Photo",
                                style = typography.displayLabel,
                            )
                        }
                    }
                    LabeledFieldError(uiState.fieldErrors["imageUrl"])
                    if (uiState.imageUrl.isNotBlank()) {
                        AsyncImage(
                            model = uiState.imageUrl,
                            contentDescription = "Recipe cover photo",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(160.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .border(1.dp, PastoralColors.Bark, RoundedCornerShape(4.dp)),
                        )
                    }
                    PastoralTextField(
                        value = uiState.imageUrl,
                        onValueChange = { viewModel.updateImageUrl(it) },
                        placeholder = "Or paste cover image URL (optional)",
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            PastoralLedgerCard {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        BasicText(text = "Ingredients", style = typography.displayTitle)
                        PixelKeycap(
                            onClick = { viewModel.addIngredientRow() },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(text = "+ Add", style = typography.displayLabel)
                        }
                    }
                    LabeledFieldError(uiState.fieldErrors["ingredients"])
                    uiState.ingredients.forEachIndexed { index, row ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            PastoralTextField(
                                value = row.amountText,
                                onValueChange = { viewModel.updateIngredient(index, amountText = it) },
                                placeholder = "Amt",
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                modifier = Modifier.weight(0.22f),
                            )
                            PastoralTextField(
                                value = row.unit,
                                onValueChange = { viewModel.updateIngredient(index, unit = it) },
                                placeholder = "Unit",
                                modifier = Modifier.weight(0.24f),
                            )
                            PastoralTextField(
                                value = row.name,
                                onValueChange = { viewModel.updateIngredient(index, name = it) },
                                placeholder = "Ingredient",
                                modifier = Modifier.weight(0.44f),
                            )
                            if (uiState.ingredients.size > 1) {
                                PixelKeycap(
                                    onClick = { viewModel.removeIngredientRow(index) },
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                                ) {
                                    BasicText(text = "×", style = typography.displayLabel)
                                }
                            }
                        }
                    }
                }
            }

            PastoralLedgerCard {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        BasicText(text = "Instructions", style = typography.displayTitle)
                        PixelKeycap(
                            onClick = { viewModel.addInstructionStep() },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(text = "+ Step", style = typography.displayLabel)
                        }
                    }
                    LabeledFieldError(uiState.fieldErrors["instructions"])
                    uiState.instructions.forEachIndexed { index, stepText ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Box(
                                modifier = Modifier
                                    .walnutPlaque()
                                    .padding(horizontal = 8.dp, vertical = 6.dp),
                            ) {
                                BasicText(
                                    text = "${index + 1}",
                                    style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                                )
                            }
                            PastoralTextField(
                                value = stepText,
                                onValueChange = { viewModel.updateInstruction(index, it) },
                                placeholder = "Describe step ${index + 1}...",
                                singleLine = false,
                                modifier = Modifier.weight(1f),
                            )
                            if (uiState.instructions.size > 1) {
                                PixelKeycap(
                                    onClick = { viewModel.removeInstructionStep(index) },
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                                ) {
                                    BasicText(text = "×", style = typography.displayLabel)
                                }
                            }
                        }
                    }
                }
            }

            val saveLabel = when {
                uiState.isSubmitting -> "Saving..."
                uiState.mode == RecipeAuthorMode.CreateVariation -> "Save Variation"
                uiState.mode == RecipeAuthorMode.ImportRecipe -> "Save Imported Recipe"
                uiState.mode == RecipeAuthorMode.EditExisting -> "Save Changes"
                else -> "Save Recipe"
            }

            PixelKeycap(
                onClick = { viewModel.submit(onSuccess = onSaved) },
                containerColor = PastoralColors.Sage,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                BasicText(
                    text = saveLabel,
                    style = typography.displayLabel.copy(
                        color = PastoralColors.ParchmentHi,
                        fontWeight = FontWeight.Bold,
                    ),
                )
            }
        }
    }
}

@Composable
private fun LabeledFieldError(message: String?) {
    if (message.isNullOrBlank()) return
    val typography = LocalPastoralTypography.current
    BasicText(
        text = message,
        style = typography.bodyMuted.copy(
            color = PastoralColors.Crimson,
            fontWeight = FontWeight.Medium,
        ),
    )
}
