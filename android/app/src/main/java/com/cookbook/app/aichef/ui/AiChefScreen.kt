package com.cookbook.app.aichef.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.cookbook.app.aichef.domain.AiChefRecipeDraft
import com.cookbook.app.domain.model.MealSlot
import com.cookbook.app.domain.model.NutritionPerServing
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.SectionPixelIcon
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors
import kotlin.math.roundToInt

@Composable
fun AiChefScreen(
    viewModel: AiChefViewModel,
    onOpenCookbook: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val typography = LocalPastoralTypography.current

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
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SectionPixelIcon(CookBookDestination.AiChef, sizeDp = 20.dp)
            BasicText(
                text = "AI Chef",
                style = typography.displayTitle.copy(color = PastoralColors.Ink),
            )
        }

        PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                BasicText(
                    text = "MEAL SLOT",
                    style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    MealSlot.entries.forEach { slot ->
                        val selected = uiState.selectedMealSlot == slot
                        FilterChipPill(
                            label = slot.label,
                            selected = selected,
                            onClick = { viewModel.selectMealSlot(slot) },
                        )
                    }
                }

                BasicText(
                    text = "DIETARY PREFERENCES",
                    style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AiChefViewModel.DIET_OPTIONS.forEach { diet ->
                        FilterChipPill(
                            label = diet,
                            selected = diet in uiState.selectedDiets,
                            onClick = { viewModel.toggleDiet(diet) },
                        )
                    }
                }

                BasicText(
                    text = "CUISINE INSPIRATION",
                    style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AiChefViewModel.CUISINE_OPTIONS.forEach { cuisine ->
                        FilterChipPill(
                            label = cuisine,
                            selected = cuisine in uiState.selectedCuisines,
                            onClick = { viewModel.toggleCuisine(cuisine) },
                        )
                    }
                }

                BasicText(
                    text = "PANTRY INGREDIENTS (COMMA SEPARATED)",
                    style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                )
                PastoralTextField(
                    value = uiState.pantryInput,
                    onValueChange = viewModel::updatePantryInput,
                    placeholder = "e.g. chickpeas, lemon, spinach",
                    singleLine = true,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        BasicText(
                            text = "MAX CALORIES",
                            style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                        )
                        PastoralTextField(
                            value = uiState.maxCaloriesInput,
                            onValueChange = viewModel::updateMaxCaloriesInput,
                            placeholder = "e.g. 600",
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        )
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        BasicText(
                            text = "MIN PROTEIN (G)",
                            style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                        )
                        PastoralTextField(
                            value = uiState.minProteinInput,
                            onValueChange = viewModel::updateMinProteinInput,
                            placeholder = "e.g. 25",
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PixelKeycap(
                        onClick = viewModel::generate,
                        enabled = !uiState.isGenerating,
                        containerColor = PastoralColors.Sage,
                        modifier = Modifier.weight(1f),
                    ) {
                        BasicText(
                            text = if (uiState.isGenerating) "Chef is cooking..." else "Generate Recipe",
                            style = typography.body.copy(
                                color = PastoralColors.ParchmentHi,
                                fontWeight = FontWeight.Bold,
                            ),
                        )
                    }
                    if (uiState.isGenerating) {
                        PixelKeycap(
                            onClick = viewModel::cancelGeneration,
                            containerColor = PastoralColors.Crimson,
                        ) {
                            BasicText(
                                text = "Cancel",
                                style = typography.body.copy(
                                    color = PastoralColors.ParchmentHi,
                                    fontWeight = FontWeight.Bold,
                                ),
                            )
                        }
                    }
                }
            }
        }

        val error = uiState.errorMessage
        if (!error.isNullOrBlank()) {
            PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicText(
                        text = error,
                        style = typography.body.copy(color = PastoralColors.Crimson),
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    PixelKeycap(
                        onClick = viewModel::clearError,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        BasicText("Dismiss", style = typography.pixelTag.copy(color = PastoralColors.Ink))
                    }
                }
            }
        }

        val generated = uiState.generated
        if (generated != null) {
            GeneratedRecipeCard(
                draft = generated.recipe,
                isSaving = uiState.isSaving,
                isSaved = uiState.savedRecipe != null,
                onSaveToCookbook = viewModel::saveToCookbook,
                onOpenCookbook = onOpenCookbook,
            )
        }
    }
}

@Composable
private fun FilterChipPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Box(
        modifier = Modifier
            .background(
                if (selected) PastoralColors.Honey else PastoralColors.ParchmentHi,
                RoundedCornerShape(2.dp),
            )
            .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp),
    ) {
        BasicText(
            text = label,
            style = typography.pixelTag.copy(
                color = PastoralColors.Ink,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            ),
        )
    }
}

@Composable
private fun GeneratedRecipeCard(
    draft: AiChefRecipeDraft,
    isSaving: Boolean,
    isSaved: Boolean,
    onSaveToCookbook: () -> Unit,
    onOpenCookbook: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    PastoralLedgerCard(modifier = Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            BasicText(
                text = draft.title,
                style = typography.displayLabel.copy(color = PastoralColors.Ink),
            )
            if (draft.summary.isNotBlank()) {
                BasicText(
                    text = draft.summary,
                    style = typography.body.copy(color = PastoralColors.InkMuted),
                )
            }
            if (draft.inspirationReasoning.isNotBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(PastoralColors.SandSlot, RoundedCornerShape(2.dp))
                        .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                        .padding(10.dp),
                ) {
                    BasicText(
                        text = draft.inspirationReasoning,
                        style = typography.body.copy(color = PastoralColors.Ink),
                    )
                }
            }

            NutritionSummaryRow(draft.nutritionPerServing, draft.servings)

            if (draft.ingredients.isNotEmpty()) {
                BasicText(
                    text = "INGREDIENTS",
                    style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                )
                draft.ingredients.forEach { ing ->
                    val amountText = if (ing.amount > 0) "${ing.amount} " else ""
                    val unitText = if (ing.unit.isNotBlank()) "${ing.unit} " else ""
                    BasicText(
                        text = "• $amountText$unitText${ing.name}".trim(),
                        style = typography.body.copy(color = PastoralColors.Ink),
                    )
                }
            }

            if (draft.instructions.isNotEmpty()) {
                BasicText(
                    text = "INSTRUCTIONS",
                    style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
                )
                draft.instructions.forEach { step ->
                    BasicText(
                        text = "${step.stepNumber}. ${step.text}",
                        style = typography.body.copy(color = PastoralColors.Ink),
                    )
                }
            }

            Spacer(modifier = Modifier.height(4.dp))
            if (isSaved) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicText(
                        text = "Saved to your Cookbook!",
                        style = typography.body.copy(
                            color = PastoralColors.Sage,
                            fontWeight = FontWeight.Bold,
                        ),
                        modifier = Modifier.weight(1f),
                    )
                    PixelKeycap(
                        onClick = onOpenCookbook,
                        containerColor = PastoralColors.Honey,
                    ) {
                        BasicText(
                            text = "Open Cookbook",
                            style = typography.pixelTag.copy(color = PastoralColors.Ink),
                        )
                    }
                }
            } else {
                PixelKeycap(
                    onClick = onSaveToCookbook,
                    enabled = !isSaving,
                    containerColor = PastoralColors.Honey,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = if (isSaving) "Saving..." else "Save to Cookbook",
                        style = typography.body.copy(
                            color = PastoralColors.Ink,
                            fontWeight = FontWeight.Bold,
                        ),
                    )
                }
            }
        }
    }
}

@Composable
private fun NutritionSummaryRow(
    nutrition: NutritionPerServing?,
    servings: Int,
) {
    val typography = LocalPastoralTypography.current
    if (nutrition == null) return
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        BasicText(
            text = "NUTRITION PER SERVING ($servings SERVINGS)",
            style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            NutritionBadge("${nutrition.calories.roundToInt()} kcal", Modifier.weight(1f))
            NutritionBadge("${nutrition.proteinG.roundToInt()}g P", Modifier.weight(1f))
            NutritionBadge("${nutrition.carbsG.roundToInt()}g C", Modifier.weight(1f))
            NutritionBadge("${nutrition.fatG.roundToInt()}g F", Modifier.weight(1f))
        }
    }
}

@Composable
private fun NutritionBadge(text: String, modifier: Modifier = Modifier) {
    val typography = LocalPastoralTypography.current
    Box(
        modifier = modifier
            .background(PastoralColors.ParchmentHi, RoundedCornerShape(2.dp))
            .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
            .padding(vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(
            text = text,
            style = typography.pixelTag.copy(
                color = PastoralColors.Ink,
                fontWeight = FontWeight.Bold,
            ),
        )
    }
}
