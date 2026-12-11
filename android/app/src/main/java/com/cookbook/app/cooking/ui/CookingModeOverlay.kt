package com.cookbook.app.cooking.ui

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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cookbook.app.cooking.ActiveCookingTimer
import com.cookbook.app.cooking.CookingModeUiState
import com.cookbook.app.cooking.MAX_SERVINGS
import com.cookbook.app.cooking.MIN_SERVINGS
import com.cookbook.app.cooking.StepTimerSpec
import com.cookbook.app.cooking.TimerStatus
import com.cookbook.app.cooking.formatTimerClock
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors

private object DarkKitchenColors {
    val Surface = Color(0xFF140C07)
    val Card = Color(0xFF23150C)
    val CardBorder = Color(0xFF5A3118)
    val TextPrimary = Color(0xFFFFF4D4)
    val TextMuted = Color(0xFFD6B98E)
    val Accent = PastoralColors.Amber
    val DoneGreen = PastoralColors.Sage
}

@Composable
fun CookingModeOverlay(
    uiState: CookingModeUiState,
    activeTimers: List<ActiveCookingTimer>,
    onPreviousStep: () -> Unit,
    onNextStep: () -> Unit,
    onChangeServings: (Int) -> Unit,
    onToggleIngredient: (Int) -> Unit,
    onStartTimer: (StepTimerSpec) -> Unit,
    onPauseTimer: (String) -> Unit,
    onResumeTimer: (String) -> Unit,
    onAddMinute: (String) -> Unit,
    onResetTimer: (String) -> Unit,
    onDismissTimer: (String) -> Unit,
    onClose: () -> Unit,
) {
    val view = LocalView.current
    DisposableEffect(view) {
        val previous = view.keepScreenOn
        view.keepScreenOn = true
        onDispose {
            view.keepScreenOn = previous
        }
    }

    val typography = LocalPastoralTypography.current
    var showIngredients by remember { mutableStateOf(false) }
    val instructions = uiState.instructions
    val currentStep = uiState.currentStep
    val totalSteps = instructions.size

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(DarkKitchenColors.Surface)
            .windowInsetsPadding(WindowInsets.statusBars)
            .windowInsetsPadding(WindowInsets.navigationBars)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Top Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                BasicText(
                    text = uiState.recipe?.title.orEmpty(),
                    style = typography.displayTitle.copy(
                        color = DarkKitchenColors.TextPrimary,
                        fontSize = 18.sp,
                    ),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                BasicText(
                    text = "COOKING MODE • SCREEN AWAKE",
                    style = typography.pixelTag.copy(
                        color = DarkKitchenColors.Accent,
                        fontSize = 10.sp,
                    ),
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PixelKeycap(
                    onClick = { showIngredients = !showIngredients },
                    containerColor = if (showIngredients) DarkKitchenColors.Accent else PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    BasicText(
                        text = if (showIngredients) "Steps" else "Ingredients (${uiState.scaledIngredients.size})",
                        style = typography.pixelTag,
                    )
                }
                PixelKeycap(
                    onClick = onClose,
                    containerColor = PastoralColors.Crimson,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    BasicText(
                        text = "Exit",
                        style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                    )
                }
            }
        }

        // Main Content (Step Focus or Shared Ingredients Checklist)
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .clip(RoundedCornerShape(4.dp))
                .background(DarkKitchenColors.Card)
                .border(2.dp, DarkKitchenColors.CardBorder, RoundedCornerShape(4.dp))
                .padding(16.dp),
        ) {
            if (showIngredients) {
                CookingIngredientsPanel(
                    uiState = uiState,
                    onChangeServings = onChangeServings,
                    onToggleIngredient = onToggleIngredient,
                )
            } else if (currentStep != null) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    BasicText(
                        text = "STEP ${uiState.currentStepIndex + 1} OF $totalSteps",
                        style = typography.pixelTag.copy(
                            color = DarkKitchenColors.Accent,
                            fontSize = 12.sp,
                        ),
                    )

                    BasicText(
                        text = currentStep.text,
                        style = typography.body.copy(
                            color = DarkKitchenColors.TextPrimary,
                            fontSize = 20.sp,
                            lineHeight = 30.sp,
                            fontWeight = FontWeight.Medium,
                        ),
                    )

                    if (uiState.currentStepTimers.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            BasicText(
                                text = "DETECTED STEP TIMERS",
                                style = typography.pixelTag.copy(color = DarkKitchenColors.TextMuted),
                            )
                            Row(
                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                uiState.currentStepTimers.forEach { spec ->
                                    PixelKeycap(
                                        onClick = { onStartTimer(spec) },
                                        containerColor = DarkKitchenColors.Accent,
                                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                    ) {
                                        BasicText(
                                            text = "▶ Start ${spec.label}",
                                            style = typography.pixelTag,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Active Concurrent Timers Bar
        if (activeTimers.isNotEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(4.dp))
                    .background(DarkKitchenColors.Card)
                    .border(2.dp, DarkKitchenColors.CardBorder, RoundedCornerShape(4.dp))
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BasicText(
                    text = "ACTIVE STEP TIMERS (${activeTimers.size})",
                    style = typography.pixelTag.copy(color = DarkKitchenColors.TextMuted),
                )
                activeTimers.forEach { timer ->
                    ActiveTimerRow(
                        timer = timer,
                        onPause = { onPauseTimer(timer.instanceId) },
                        onResume = { onResumeTimer(timer.instanceId) },
                        onAddMinute = { onAddMinute(timer.instanceId) },
                        onReset = { onResetTimer(timer.instanceId) },
                        onDismiss = { onDismissTimer(timer.instanceId) },
                    )
                }
            }
        }

        // Bottom Step Navigation
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            PixelKeycap(
                onClick = onPreviousStep,
                enabled = uiState.currentStepIndex > 0,
                containerColor = PastoralColors.ParchmentHi,
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(vertical = 12.dp),
            ) {
                BasicText(
                    text = "← Previous",
                    style = typography.displayLabel,
                )
            }
            PixelKeycap(
                onClick = onNextStep,
                enabled = uiState.currentStepIndex < totalSteps - 1,
                containerColor = DarkKitchenColors.Accent,
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(vertical = 12.dp),
            ) {
                BasicText(
                    text = "Next Step →",
                    style = typography.displayLabel,
                )
            }
        }
    }
}

@Composable
private fun CookingIngredientsPanel(
    uiState: CookingModeUiState,
    onChangeServings: (Int) -> Unit,
    onToggleIngredient: (Int) -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            BasicText(
                text = "SERVINGS: ${uiState.targetServings}",
                style = typography.pixelTag.copy(color = DarkKitchenColors.Accent),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PixelKeycap(
                    onClick = { onChangeServings(uiState.targetServings - 1) },
                    enabled = uiState.targetServings > MIN_SERVINGS,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    BasicText("-", style = typography.displayLabel)
                }
                PixelKeycap(
                    onClick = { onChangeServings(uiState.targetServings + 1) },
                    enabled = uiState.targetServings < MAX_SERVINGS,
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    BasicText("+", style = typography.displayLabel)
                }
            }
        }

        uiState.scaledIngredients.forEachIndexed { index, item ->
            val checked = index in uiState.checkedIngredientIndices
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(2.dp))
                    .background(if (checked) Color(0xFF1A2916) else Color(0xFF2E1C11))
                    .border(
                        1.dp,
                        if (checked) DarkKitchenColors.DoneGreen else DarkKitchenColors.CardBorder,
                        RoundedCornerShape(2.dp),
                    )
                    .clickable { onToggleIngredient(index) }
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(20.dp)
                        .background(if (checked) DarkKitchenColors.DoneGreen else Color.Transparent)
                        .border(2.dp, DarkKitchenColors.TextPrimary),
                    contentAlignment = Alignment.Center,
                ) {
                    if (checked) {
                        BasicText(
                            text = "✓",
                            style = typography.pixelTag.copy(color = DarkKitchenColors.TextPrimary),
                        )
                    }
                }
                val qty = buildString {
                    if (item.formattedAmount.isNotBlank() && item.formattedAmount != "0") {
                        append(item.formattedAmount).append(' ')
                    }
                    if (item.unit.isNotBlank()) {
                        append(item.unit).append(' ')
                    }
                    append(item.name)
                }
                BasicText(
                    text = qty,
                    style = typography.body.copy(
                        color = if (checked) DarkKitchenColors.TextMuted else DarkKitchenColors.TextPrimary,
                        textDecoration = if (checked) TextDecoration.LineThrough else TextDecoration.None,
                    ),
                )
            }
        }
    }
}

@Composable
private fun ActiveTimerRow(
    timer: ActiveCookingTimer,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onAddMinute: () -> Unit,
    onReset: () -> Unit,
    onDismiss: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    val clockColor = when (timer.status) {
        TimerStatus.Done -> DarkKitchenColors.DoneGreen
        TimerStatus.Running -> DarkKitchenColors.Accent
        TimerStatus.Paused -> DarkKitchenColors.TextMuted
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0xFF1A100A), RoundedCornerShape(2.dp))
            .border(1.dp, DarkKitchenColors.CardBorder, RoundedCornerShape(2.dp))
            .padding(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            BasicText(
                text = if (timer.status == TimerStatus.Done) "DONE!" else formatTimerClock(timer.remainingSeconds),
                style = typography.displayTitle.copy(color = clockColor, fontSize = 18.sp),
            )
            BasicText(
                text = "Step ${timer.stepNumber} • ${timer.label}",
                style = typography.bodyMuted.copy(color = DarkKitchenColors.TextMuted, fontSize = 11.sp),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (timer.status == TimerStatus.Running) {
                PixelKeycap(
                    onClick = onPause,
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                ) {
                    BasicText("Pause", style = typography.pixelTag.copy(fontSize = 10.sp))
                }
            } else if (timer.status == TimerStatus.Paused) {
                PixelKeycap(
                    onClick = onResume,
                    containerColor = DarkKitchenColors.Accent,
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                ) {
                    BasicText("Resume", style = typography.pixelTag.copy(fontSize = 10.sp))
                }
            }

            PixelKeycap(
                onClick = onAddMinute,
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
            ) {
                BasicText("+1m", style = typography.pixelTag.copy(fontSize = 10.sp))
            }

            PixelKeycap(
                onClick = onReset,
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
            ) {
                BasicText("Reset", style = typography.pixelTag.copy(fontSize = 10.sp))
            }

            PixelKeycap(
                onClick = onDismiss,
                containerColor = PastoralColors.Crimson,
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
            ) {
                BasicText(
                    "✕",
                    style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi, fontSize = 10.sp),
                )
            }
        }
    }
}
