package com.cookbook.app.grocery.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.cookbook.app.grocery.data.GroceryItem
import com.cookbook.app.planner.data.PlannerCalendar
import com.cookbook.app.planner.ui.BannerNote
import com.cookbook.app.ui.components.PastoralLedgerCard
import com.cookbook.app.ui.components.PastoralTextField
import com.cookbook.app.ui.components.PixelKeycap
import com.cookbook.app.ui.components.scrollRibbon
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors
import java.time.LocalDate

@Composable
fun GroceryScreen(
    viewModel: GroceryViewModel,
    modifier: Modifier = Modifier,
) {
    val state by viewModel.uiState.collectAsState()
    val typography = LocalPastoralTypography.current

    var itemName by remember { mutableStateOf("") }
    var itemAmount by remember { mutableStateOf("") }
    var itemUnit by remember { mutableStateOf("") }

    val weekDays = remember { PlannerCalendar.weekDaysFor(LocalDate.now()) }
    var importStart by remember { mutableStateOf(weekDays.first().toString()) }
    var importEnd by remember { mutableStateOf(weekDays.last().toString()) }

    val uncheckedCount = remember(state.items) { state.items.count { !it.checked } }
    val checkedCount = remember(state.items) { state.items.count { it.checked } }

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
                BasicText(text = "Grocery List", style = typography.displayTitle)
                BasicText(
                    text = "$uncheckedCount to buy · $checkedCount checked",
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

        // Checklist-first layout: items right at the top for in-store shoppers.
        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicText(
                        text = "Checklist",
                        style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    )
                    if (checkedCount > 0) {
                        PixelKeycap(
                            onClick = { viewModel.clearChecked() },
                            enabled = !state.isMutating,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        ) {
                            BasicText(
                                text = "Clear Checked",
                                style = typography.navLabel.copy(color = PastoralColors.Crimson),
                            )
                        }
                    }
                }

                if (state.items.isEmpty()) {
                    BasicText(
                        text = "Your Grocery List is empty. Add an item or import from your Meal Planner below.",
                        style = typography.bodyMuted,
                    )
                } else {
                    state.items.forEach { item ->
                        GroceryChecklistRow(
                            item = item,
                            onToggle = { viewModel.toggleItem(item.id, !item.checked) },
                            onDelete = { viewModel.deleteItem(item.id) },
                        )
                    }
                }
            }
        }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicText(
                    text = "Add Manual Item",
                    style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                )
                PastoralTextField(
                    value = itemName,
                    onValueChange = { itemName = it },
                    placeholder = "Item name (e.g. Olive Oil)",
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PastoralTextField(
                        value = itemAmount,
                        onValueChange = { itemAmount = it },
                        placeholder = "Qty",
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f),
                    )
                    PastoralTextField(
                        value = itemUnit,
                        onValueChange = { itemUnit = it },
                        placeholder = "Unit (e.g. tbsp)",
                        modifier = Modifier.weight(1.5f),
                    )
                }
                PixelKeycap(
                    onClick = {
                        viewModel.addManualItem(itemName, itemAmount, itemUnit)
                        itemName = ""
                        itemAmount = ""
                        itemUnit = ""
                    },
                    enabled = !state.isMutating,
                    containerColor = PastoralColors.Amber,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = "+ Add Item",
                        style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                    )
                }
            }
        }

        PastoralLedgerCard {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                BasicText(
                    text = "Import from Scheduled Meals",
                    style = typography.displayLabel.copy(fontWeight = FontWeight.Bold),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PastoralTextField(
                        value = importStart,
                        onValueChange = { importStart = it },
                        placeholder = "Start YYYY-MM-DD",
                        modifier = Modifier.weight(1f),
                    )
                    PastoralTextField(
                        value = importEnd,
                        onValueChange = { importEnd = it },
                        placeholder = "End YYYY-MM-DD",
                        modifier = Modifier.weight(1f),
                    )
                }
                PixelKeycap(
                    onClick = { viewModel.importFromMealPlan(importStart, importEnd) },
                    enabled = !state.isMutating,
                    containerColor = PastoralColors.Sage,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    BasicText(
                        text = "Import Meal Plan Ingredients",
                        style = typography.displayLabel.copy(color = PastoralColors.ParchmentHi),
                    )
                }
            }
        }
    }
}

@Composable
private fun GroceryChecklistRow(
    item: GroceryItem,
    onToggle: () -> Unit,
    onDelete: () -> Unit,
) {
    val typography = LocalPastoralTypography.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .background(
                color = if (item.checked) PastoralColors.SandSlot else PastoralColors.ParchmentHi,
                shape = RoundedCornerShape(2.dp),
            )
            .border(1.dp, PastoralColors.Bark, RoundedCornerShape(2.dp))
            .clickable(onClick = onToggle)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier
                .size(24.dp)
                .background(
                    color = if (item.checked) PastoralColors.Sage else PastoralColors.Parchment,
                    shape = RoundedCornerShape(2.dp),
                )
                .border(2.dp, PastoralColors.Bark, RoundedCornerShape(2.dp)),
            contentAlignment = Alignment.Center,
        ) {
            if (item.checked) {
                BasicText(
                    text = "✓",
                    style = typography.displayLabel.copy(color = PastoralColors.ParchmentHi),
                )
            }
        }

        Column(modifier = Modifier.weight(1f)) {
            BasicText(
                text = item.name,
                style = typography.body.copy(
                    textDecoration = if (item.checked) TextDecoration.LineThrough else TextDecoration.None,
                    color = if (item.checked) PastoralColors.InkMuted else PastoralColors.Ink,
                ),
            )
            val qtyParts = listOfNotNull(
                item.amount?.let { amt -> if (amt % 1.0 == 0.0) amt.toInt().toString() else amt.toString() },
                item.unit.takeIf { it.isNotBlank() },
            ).joinToString(" ")
            if (qtyParts.isNotEmpty()) {
                BasicText(text = qtyParts, style = typography.bodyMuted)
            }
        }

        PixelKeycap(
            onClick = onDelete,
            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
        ) {
            BasicText(
                text = "×",
                style = typography.displayLabel.copy(color = PastoralColors.Crimson),
            )
        }
    }
}
