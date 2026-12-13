package com.cookbook.app.planner.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cookbook.app.planner.data.PlannedMeal
import com.cookbook.app.planner.data.PlannerCalendar
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.components.walnutPlaque
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

@Composable
fun PlannerScreen(
    viewModel: PlannerViewModel,
    modifier: Modifier = Modifier,
) {
    val state by viewModel.uiState.collectAsState()
    val typography = LocalPastoralTypography.current
    var showScheduleForm by remember { mutableStateOf(false) }
    var editingMeal by remember { mutableStateOf<PlannedMeal?>(null) }

    val mealCountsByDate = remember(state.mealsInRange) {
        state.mealsInRange.groupingBy { it.planDate }.eachCount()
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
                BasicText(text = "Meal Planner", style = typography.displayTitle)
                BasicText(
                    text = "${state.visibleMonth.month.getDisplayName(TextStyle.FULL, Locale.getDefault())} ${state.visibleMonth.year}",
                    style = typography.bodyMuted,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                PixelKeycap(
                    onClick = { viewModel.toggleMonthExpanded() },
                    containerColor = if (state.monthExpanded) PastoralColors.Amber else PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    BasicText(
                        text = if (state.monthExpanded) "Week" else "Month",
                        style = typography.displayLabel,
                    )
                }
                PixelKeycap(
                    onClick = { viewModel.refreshVisibleRange() },
                    containerColor = PastoralColors.ParchmentHi,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    BasicText(text = "Sync", style = typography.displayLabel)
                }
            }
        }

        state.offlineNotice?.let { notice ->
            BannerNote(text = notice, isError = false)
        }
        state.errorMessage?.let { err ->
            BannerNote(text = err, isError = true)
        }
        state.statusMessage?.let { msg ->
            BannerNote(text = msg, isError = false)
        }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    PixelKeycap(
                        onClick = {
                            if (state.monthExpanded) viewModel.shiftMonth(-1) else viewModel.shiftWeek(-1)
                        },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        BasicText(text = "<", style = typography.displayLabel)
                    }
                    BasicText(
                        text = state.selectedDate.toString(),
                        style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    )
                    PixelKeycap(
                        onClick = {
                            if (state.monthExpanded) viewModel.shiftMonth(1) else viewModel.shiftWeek(1)
                        },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        BasicText(text = ">", style = typography.displayLabel)
                    }
                }

                if (!state.monthExpanded) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        state.weekDays.forEach { day ->
                            DayStripCell(
                                date = day,
                                selected = day == state.selectedDate,
                                inCurrentMonth = true,
                                mealCount = mealCountsByDate[day.toString()] ?: 0,
                                onClick = { viewModel.selectDate(day) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(modifier = Modifier.fillMaxWidth()) {
                            listOf("Su", "Mo", "Tu", "We", "Th", "Fr", "Sa").forEach { label ->
                                Box(
                                    modifier = Modifier.weight(1f),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    BasicText(text = label, style = typography.pixelTag)
                                }
                            }
                        }
                        state.monthWeeks.forEach { week ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                week.forEach { cell ->
                                    DayStripCell(
                                        date = cell.date,
                                        selected = cell.date == state.selectedDate,
                                        inCurrentMonth = cell.inCurrentMonth,
                                        mealCount = mealCountsByDate[cell.date.toString()] ?: 0,
                                        onClick = { viewModel.selectDate(cell.date) },
                                        modifier = Modifier.weight(1f),
                                        compact = true,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BasicText(
                text = "Meals (${state.mealsForSelectedDate.size})",
                style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
            )
            PixelKeycap(
                onClick = {
                    editingMeal = null
                    showScheduleForm = !showScheduleForm
                },
                containerColor = PastoralColors.Amber,
            ) {
                BasicText(
                    text = if (showScheduleForm) "Close" else "+ Schedule Meal",
                    style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                )
            }
        }

        if (showScheduleForm) {
            ScheduleMealCard(
                selectedDate = state.selectedDate.toString(),
                recipes = state.cookbookRecipes,
                isMutating = state.isMutating,
                onSchedule = { slot, recipeId, servings ->
                    viewModel.scheduleMeal(
                        planDates = listOf(state.selectedDate.toString()),
                        mealSlot = slot,
                        recipeId = recipeId,
                        servingsMultiplier = servings,
                    )
                    showScheduleForm = false
                },
            )
        }

        editingMeal?.let { meal ->
            EditMealCard(
                meal = meal,
                isMutating = state.isMutating,
                onSave = { slot, servings ->
                    viewModel.updateMeal(
                        mealId = meal.id,
                        mealSlot = slot,
                        servingsMultiplier = servings,
                    )
                    editingMeal = null
                },
                onCancel = { editingMeal = null },
            )
        }

        if (state.mealsForSelectedDate.isEmpty()) {
            PastoralLedgerCard {
                BasicText(
                    text = "No Meals scheduled for ${state.selectedDate}. Tap + Schedule Meal to add one.",
                    style = typography.bodyMuted,
                )
            }
        } else {
            state.mealsForSelectedDate.forEach { meal ->
                PlannedMealCard(
                    meal = meal,
                    onEdit = {
                        showScheduleForm = false
                        editingMeal = meal
                    },
                    onRemove = { viewModel.removeMeal(meal.id) },
                )
            }
        }
    }
}

@Composable
private fun DayStripCell(
    date: LocalDate,
    selected: Boolean,
    inCurrentMonth: Boolean,
    mealCount: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
) {
    val typography = LocalPastoralTypography.current
    val bg = when {
        selected -> PastoralColors.Amber
        inCurrentMonth -> PastoralColors.ParchmentHi
        else -> PastoralColors.SandSlot
    }
    Column(
        modifier = modifier
            .heightIn(min = if (compact) 44.dp else 56.dp)
            .background(bg, RoundedCornerShape(2.dp))
            .border(
                width = if (selected) 2.dp else 1.dp,
                color = PastoralColors.Bark,
                shape = RoundedCornerShape(2.dp),
            )
            .clickable(onClick = onClick)
            .padding(vertical = 4.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        if (!compact) {
            BasicText(
                text = date.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault()).take(2),
                style = typography.pixelTag.copy(color = PastoralColors.InkMuted),
            )
        }
        BasicText(
            text = date.dayOfMonth.toString(),
            style = typography.displayLabel.copy(
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = if (inCurrentMonth) PastoralColors.Ink else PastoralColors.InkMuted,
            ),
        )
        if (mealCount > 0) {
            Box(
                modifier = Modifier
                    .padding(top = 2.dp)
                    .size(6.dp)
                    .background(PastoralColors.Sage, RoundedCornerShape(1.dp)),
            )
        }
    }
}

@Composable
private fun PlannedMealCard(
    meal: PlannedMeal,
    onEdit: () -> Unit,
    onRemove: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    PastoralLedgerCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .walnutPlaque()
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                ) {
                    BasicText(
                        text = meal.mealSlot.uppercase(Locale.getDefault()),
                        style = typography.pixelTag.copy(color = PastoralColors.ParchmentHi),
                    )
                }
                BasicText(
                    text = "${meal.servingsMultiplier}x servings",
                    style = typography.bodyMuted,
                )
            }
            BasicText(
                text = meal.recipe.title,
                style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
            )
            meal.recipe.nutritionPerServing?.let { n ->
                val kcal = (n.calories * meal.servingsMultiplier).toInt()
                val protein = (n.proteinG * meal.servingsMultiplier).toInt()
                BasicText(
                    text = "$kcal kcal · ${protein}g protein",
                    style = typography.bodyMuted,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PixelKeycap(
                    onClick = onEdit,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(text = "Edit", style = typography.displayLabel)
                }
                PixelKeycap(
                    onClick = onRemove,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    BasicText(
                        text = "Remove",
                        style = typography.displayLabel.copy(color = PastoralColors.Crimson),
                    )
                }
            }
        }
    }
}

@Composable
private fun ScheduleMealCard(
    selectedDate: String,
    recipes: List<com.cookbook.app.planner.data.PlannedRecipeSummary>,
    isMutating: Boolean,
    onSchedule: (slot: String, recipeId: String, servings: Double) -> Unit,
) {
    val typography = LocalPastoralTypography.current
    var selectedSlot by remember { mutableStateOf("dinner") }
    var selectedRecipeId by remember(recipes) { mutableStateOf(recipes.firstOrNull()?.id ?: "") }
    var manualRecipeId by remember { mutableStateOf("") }
    var servingsText by remember { mutableStateOf("1.0") }

    PastoralLedgerCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BasicText(
                text = "Schedule for $selectedDate",
                style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                PlannerCalendar.mealSlots.forEach { slot ->
                    PixelKeycap(
                        onClick = { selectedSlot = slot },
                        containerColor = if (selectedSlot == slot) PastoralColors.Amber else PastoralColors.ParchmentHi,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                    ) {
                        BasicText(
                            text = slot.replaceFirstChar { it.uppercase() },
                            style = typography.navLabel.copy(color = PastoralColors.Ink),
                        )
                    }
                }
            }
            if (recipes.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    BasicText(text = "Pick Cookbook Recipe:", style = typography.bodyMuted)
                    recipes.take(6).forEach { recipe ->
                        val active = selectedRecipeId == recipe.id
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(
                                    if (active) PastoralColors.Amber else PastoralColors.ParchmentHi,
                                    RoundedCornerShape(2.dp),
                                )
                                .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
                                .clickable { selectedRecipeId = recipe.id }
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            BasicText(
                                text = recipe.title,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = typography.body,
                            )
                        }
                    }
                }
            } else {
                PastoralTextField(
                    value = manualRecipeId,
                    onValueChange = { manualRecipeId = it },
                    placeholder = "Recipe ID",
                )
            }
            PastoralTextField(
                value = servingsText,
                onValueChange = { servingsText = it },
                placeholder = "Servings multiplier (e.g. 1.0)",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            )
            val resolvedRecipeId = selectedRecipeId.ifBlank { manualRecipeId.trim() }
            val servings = servingsText.toDoubleOrNull()?.coerceIn(0.25, 24.0) ?: 1.0
            PixelKeycap(
                onClick = {
                    if (resolvedRecipeId.isNotEmpty()) {
                        onSchedule(selectedSlot, resolvedRecipeId, servings)
                    }
                },
                enabled = !isMutating && resolvedRecipeId.isNotEmpty(),
                containerColor = PastoralColors.Sage,
            ) {
                BasicText(
                    text = if (isMutating) "Saving..." else "Save Meal",
                    style = typography.displayLabel.copy(color = PastoralColors.ParchmentHi),
                )
            }
        }
    }
}

@Composable
private fun EditMealCard(
    meal: PlannedMeal,
    isMutating: Boolean,
    onSave: (slot: String, servings: Double) -> Unit,
    onCancel: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    var slot by remember(meal.id) { mutableStateOf(meal.mealSlot) }
    var servingsText by remember(meal.id) { mutableStateOf(meal.servingsMultiplier.toString()) }

    PastoralLedgerCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BasicText(
                text = "Edit ${meal.recipe.title}",
                style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                PlannerCalendar.mealSlots.forEach { candidate ->
                    PixelKeycap(
                        onClick = { slot = candidate },
                        containerColor = if (slot == candidate) PastoralColors.Amber else PastoralColors.ParchmentHi,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                    ) {
                        BasicText(
                            text = candidate.replaceFirstChar { it.uppercase() },
                            style = typography.navLabel.copy(color = PastoralColors.Ink),
                        )
                    }
                }
            }
            PastoralTextField(
                value = servingsText,
                onValueChange = { servingsText = it },
                placeholder = "Servings multiplier",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PixelKeycap(
                    onClick = {
                        val mult = servingsText.toDoubleOrNull()?.coerceIn(0.25, 24.0) ?: 1.0
                        onSave(slot, mult)
                    },
                    enabled = !isMutating,
                    containerColor = PastoralColors.Amber,
                ) {
                    BasicText(text = "Update", style = typography.displayLabel)
                }
                PixelKeycap(onClick = onCancel) {
                    BasicText(text = "Cancel", style = typography.displayLabel)
                }
            }
        }
    }
}

@Composable
internal fun BannerNote(
    text: String,
    isError: Boolean,
) {
    val typography = LocalPastoralTypography.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                color = if (isError) PastoralColors.Crimson.copy(alpha = 0.14f) else PastoralColors.SageTint,
                shape = RoundedCornerShape(2.dp),
            )
            .border(
                width = 1.dp,
                color = if (isError) PastoralColors.Crimson else PastoralColors.Bark,
                shape = RoundedCornerShape(2.dp),
            )
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        BasicText(
            text = text,
            style = typography.bodyMuted.copy(
                color = if (isError) PastoralColors.Crimson else PastoralColors.Ink,
            ),
        )
    }
}
