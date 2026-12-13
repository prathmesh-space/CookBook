package com.cookbook.app.health.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.cookbook.app.planner.ui.BannerNote
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors
import kotlin.math.roundToInt

@Composable
fun HealthScreen(
    viewModel: HealthViewModel,
    modifier: Modifier = Modifier,
) {
    val state by viewModel.uiState.collectAsState()
    val typography = LocalPastoralTypography.current

    var caloriesInput by remember(state.goal) {
        mutableStateOf(state.goal?.calories?.roundToInt()?.toString() ?: "2000")
    }
    var proteinInput by remember(state.goal) {
        mutableStateOf(state.goal?.proteinG?.roundToInt()?.toString() ?: "120")
    }
    var carbsInput by remember(state.goal) {
        mutableStateOf(state.goal?.carbsG?.roundToInt()?.toString() ?: "220")
    }
    var fatInput by remember(state.goal) {
        mutableStateOf(state.goal?.fatG?.roundToInt()?.toString() ?: "65")
    }
    var sugarInput by remember(state.goal) {
        mutableStateOf(state.goal?.sugarG?.roundToInt()?.toString() ?: "40")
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
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                BasicText(text = "Health & Goals", style = typography.displayTitle)
                BasicText(
                    text = "Compare scheduled Meals against daily Nutrition Goal targets.",
                    style = typography.bodyMuted,
                )
            }
            PixelKeycap(
                onClick = { viewModel.refresh() },
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
            ) {
                BasicText(text = "Sync", style = typography.displayLabel)
            }
        }

        state.offlineNotice?.let { BannerNote(text = it, isError = false) }
        state.errorMessage?.let { BannerNote(text = it, isError = true) }
        state.statusMessage?.let { BannerNote(text = it, isError = false) }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    PixelKeycap(
                        onClick = { viewModel.shiftDay(-1) },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        BasicText(text = "<", style = typography.displayLabel)
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        BasicText(
                            text = state.selectedDate.toString(),
                            style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                        )
                        BasicText(
                            text = "${state.dailyTotals.mealCount} scheduled Meal(s)",
                            style = typography.bodyMuted,
                        )
                    }
                    PixelKeycap(
                        onClick = { viewModel.shiftDay(1) },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        BasicText(text = ">", style = typography.displayLabel)
                    }
                }

                MacroComparisonRow("Calories", state.dailyTotals.calories, state.goal?.calories, "kcal")
                MacroComparisonRow("Protein", state.dailyTotals.proteinG, state.goal?.proteinG, "g")
                MacroComparisonRow("Carbs", state.dailyTotals.carbsG, state.goal?.carbsG, "g")
                MacroComparisonRow("Fat", state.dailyTotals.fatG, state.goal?.fatG, "g")
                MacroComparisonRow("Sugar", state.dailyTotals.sugarG, state.goal?.sugarG, "g")
            }
        }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicText(
                    text = "Daily Nutrition Goal",
                    style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                )
                GoalInputRow("Calories (kcal)", caloriesInput) { caloriesInput = it }
                GoalInputRow("Protein (g)", proteinInput) { proteinInput = it }
                GoalInputRow("Carbs (g)", carbsInput) { carbsInput = it }
                GoalInputRow("Fat (g)", fatInput) { fatInput = it }
                GoalInputRow("Sugar (g)", sugarInput) { sugarInput = it }

                PixelKeycap(
                    onClick = {
                        viewModel.saveGoal(
                            caloriesText = caloriesInput,
                            proteinText = proteinInput,
                            carbsText = carbsInput,
                            fatText = fatInput,
                            sugarText = sugarInput,
                        )
                    },
                    enabled = !state.isSaving,
                    containerColor = PastoralColors.Amber,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = if (state.isSaving) "Saving..." else "Save Nutrition Goal",
                        style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    )
                }
            }
        }
    }
}

@Composable
private fun MacroComparisonRow(
    label: String,
    actual: Double,
    target: Double?,
    unit: String,
) {
    val typography = LocalPastoralTypography.current
    val ratio = if (target != null && target > 0.0) (actual / target).toFloat() else 0f
    val clamped = ratio.coerceIn(0f, 1f)
    val over = target != null && target > 0.0 && actual > target

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            BasicText(text = label, style = typography.displayLabel)
            val targetStr = target?.roundToInt()?.toString() ?: "—"
            BasicText(
                text = "${actual.roundToInt()} / $targetStr $unit",
                style = typography.bodyMuted.copy(
                    color = if (over) PastoralColors.Crimson else PastoralColors.InkMuted,
                ),
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(10.dp)
                .background(PastoralColors.SandSlot, RoundedCornerShape(2.dp))
                .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp)),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(clamped)
                    .fillMaxHeight()
                    .background(if (over) PastoralColors.Crimson else PastoralColors.Sage),
            )
        }
    }
}

@Composable
private fun GoalInputRow(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        BasicText(
            text = label,
            style = typography.body,
            modifier = Modifier.weight(1f),
        )
        PastoralTextField(
            value = value,
            onValueChange = onValueChange,
            placeholder = "0",
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            modifier = Modifier.weight(1f),
        )
    }
}
