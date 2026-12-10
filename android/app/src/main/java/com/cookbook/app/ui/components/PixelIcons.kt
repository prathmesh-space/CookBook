package com.cookbook.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cookbook.app.navigation.CookBookDestination
import com.cookbook.app.ui.theme.PastoralColors

private fun DrawScope.px(gridSize: Int, x: Int, y: Int, w: Int, h: Int, color: Color) {
    val unitW = size.width / gridSize
    val unitH = size.height / gridSize
    drawRect(
        color = color,
        topLeft = Offset(x * unitW, y * unitH),
        size = Size(w * unitW, h * unitH),
    )
}

@Composable
fun CookBookPotIcon(
    modifier: Modifier = Modifier,
    sizeDp: Dp = 24.dp,
) {
    Canvas(modifier = modifier.size(sizeDp)) {
        val g = 32
        px(g, 1, 1, 30, 30, PastoralColors.Bark)
        px(g, 3, 3, 26, 26, PastoralColors.ParchmentHi)
        px(g, 3, 27, 26, 2, PastoralColors.SandSlot)
        px(g, 27, 3, 2, 26, PastoralColors.Honey)

        // Steam wisps
        px(g, 18, 5, 2, 2, PastoralColors.Cedar)
        px(g, 20, 7, 2, 2, PastoralColors.Cedar)
        px(g, 18, 9, 2, 2, PastoralColors.Amber)
        px(g, 23, 6, 2, 2, PastoralColors.Cedar)
        px(g, 25, 8, 2, 2, PastoralColors.Amber)

        // Lid knob & lid
        px(g, 13, 7, 4, 2, PastoralColors.Bark)
        px(g, 14, 8, 2, 1, PastoralColors.Amber)
        px(g, 9, 9, 12, 2, PastoralColors.Bark)
        px(g, 10, 10, 10, 1, PastoralColors.Oak)
        px(g, 7, 11, 16, 2, PastoralColors.Bark)
        px(g, 8, 11, 14, 1, PastoralColors.Cedar)

        // Handles
        px(g, 4, 15, 3, 2, PastoralColors.Bark)
        px(g, 5, 16, 2, 2, PastoralColors.Oak)
        px(g, 25, 15, 3, 2, PastoralColors.Bark)
        px(g, 25, 16, 2, 2, PastoralColors.Oak)

        // Crimson pot body
        px(g, 7, 13, 18, 11, PastoralColors.Bark)
        px(g, 9, 14, 14, 9, PastoralColors.Crimson)
        px(g, 9, 14, 14, 2, PastoralColors.Cedar)
        px(g, 11, 17, 2, 4, PastoralColors.Gold)
        px(g, 9, 23, 14, 2, PastoralColors.Bark)
        px(g, 10, 24, 12, 1, PastoralColors.Mahogany)
    }
}

@Composable
fun SectionPixelIcon(
    destination: CookBookDestination,
    modifier: Modifier = Modifier,
    sizeDp: Dp = 16.dp,
) {
    Canvas(modifier = modifier.size(sizeDp)) {
        val g = 16
        when (destination) {
            CookBookDestination.Home -> {
                px(g, 10, 1, 3, 3, PastoralColors.Bark)
                px(g, 11, 2, 1, 2, PastoralColors.Mahogany)
                px(g, 6, 1, 4, 1, PastoralColors.Bark)
                px(g, 4, 2, 8, 1, PastoralColors.Bark)
                px(g, 6, 2, 4, 1, PastoralColors.Crimson)
                px(g, 2, 3, 12, 1, PastoralColors.Bark)
                px(g, 4, 3, 8, 1, PastoralColors.Crimson)
                px(g, 1, 4, 14, 1, PastoralColors.Bark)
                px(g, 3, 4, 10, 1, PastoralColors.Crimson)
                px(g, 1, 5, 14, 1, PastoralColors.Bark)
                px(g, 3, 5, 10, 1, PastoralColors.Honey)
                px(g, 2, 6, 12, 8, PastoralColors.Bark)
                px(g, 3, 6, 10, 7, PastoralColors.ParchmentHi)
                px(g, 4, 7, 3, 4, PastoralColors.Bark)
                px(g, 5, 8, 1, 2, PastoralColors.Gold)
                px(g, 8, 8, 4, 5, PastoralColors.Bark)
                px(g, 9, 9, 2, 4, PastoralColors.Oak)
                px(g, 10, 11, 1, 1, PastoralColors.Gold)
                px(g, 2, 14, 12, 1, PastoralColors.Bark)
            }
            CookBookDestination.Catalog -> {
                px(g, 1, 2, 14, 11, PastoralColors.Bark)
                px(g, 2, 3, 12, 9, PastoralColors.Oak)
                px(g, 2, 3, 5, 8, PastoralColors.ParchmentHi)
                px(g, 9, 3, 5, 8, PastoralColors.Honey)
                px(g, 7, 3, 2, 9, PastoralColors.Bark)
                px(g, 3, 5, 3, 1, PastoralColors.InkMuted)
                px(g, 3, 7, 3, 1, PastoralColors.InkMuted)
                px(g, 3, 9, 3, 1, PastoralColors.InkMuted)
                px(g, 10, 5, 3, 1, PastoralColors.InkMuted)
                px(g, 10, 7, 3, 1, PastoralColors.InkMuted)
                px(g, 10, 12, 2, 3, PastoralColors.Crimson)
                px(g, 1, 12, 14, 1, PastoralColors.Bark)
            }
            CookBookDestination.Feed -> {
                px(g, 7, 1, 2, 2, PastoralColors.Bark)
                px(g, 6, 3, 4, 2, PastoralColors.Bark)
                px(g, 7, 3, 2, 2, PastoralColors.Crimson)
                px(g, 4, 5, 8, 2, PastoralColors.Bark)
                px(g, 5, 5, 6, 2, PastoralColors.Crimson)
                px(g, 3, 7, 10, 5, PastoralColors.Bark)
                px(g, 4, 7, 8, 4, PastoralColors.Crimson)
                px(g, 6, 6, 4, 5, PastoralColors.Amber)
                px(g, 5, 8, 6, 3, PastoralColors.Amber)
                px(g, 7, 8, 2, 3, PastoralColors.Gold)
                px(g, 2, 12, 12, 3, PastoralColors.Bark)
                px(g, 3, 13, 10, 1, PastoralColors.Mahogany)
            }
            CookBookDestination.Cookbook -> {
                px(g, 2, 1, 11, 13, PastoralColors.Bark)
                px(g, 3, 2, 2, 11, PastoralColors.Mahogany)
                px(g, 5, 2, 7, 11, PastoralColors.Oak)
                px(g, 6, 4, 5, 3, PastoralColors.ParchmentHi)
                px(g, 7, 5, 3, 1, PastoralColors.InkMuted)
                px(g, 7, 12, 2, 3, PastoralColors.Crimson)
            }
            CookBookDestination.AiChef -> {
                px(g, 4, 2, 8, 5, PastoralColors.Bark)
                px(g, 5, 3, 6, 4, PastoralColors.ParchmentHi)
                px(g, 3, 5, 10, 4, PastoralColors.ParchmentHi)
                px(g, 4, 9, 8, 4, PastoralColors.Bark)
                px(g, 5, 10, 6, 2, PastoralColors.Honey)
                px(g, 13, 2, 2, 2, PastoralColors.Gold)
                px(g, 1, 3, 2, 2, PastoralColors.Amber)
            }
            CookBookDestination.Planner -> {
                px(g, 2, 2, 12, 12, PastoralColors.Bark)
                px(g, 3, 3, 10, 3, PastoralColors.Crimson)
                px(g, 3, 6, 10, 7, PastoralColors.ParchmentHi)
                px(g, 4, 1, 2, 2, PastoralColors.Bark)
                px(g, 10, 1, 2, 2, PastoralColors.Bark)
                px(g, 4, 8, 2, 2, PastoralColors.Sage)
                px(g, 7, 8, 2, 2, PastoralColors.Amber)
                px(g, 10, 8, 2, 2, PastoralColors.Blueberry)
                px(g, 4, 11, 2, 1, PastoralColors.InkMuted)
                px(g, 7, 11, 2, 1, PastoralColors.InkMuted)
            }
            CookBookDestination.GroceryList -> {
                px(g, 5, 1, 6, 2, PastoralColors.Bark)
                px(g, 6, 2, 4, 1, PastoralColors.Amber)
                px(g, 2, 2, 12, 13, PastoralColors.Bark)
                px(g, 3, 4, 10, 10, PastoralColors.ParchmentHi)
                px(g, 4, 6, 2, 2, PastoralColors.Sage)
                px(g, 7, 6, 5, 1, PastoralColors.InkMuted)
                px(g, 4, 9, 2, 2, PastoralColors.Sage)
                px(g, 7, 9, 5, 1, PastoralColors.InkMuted)
                px(g, 4, 12, 2, 1, PastoralColors.InkMuted)
                px(g, 7, 12, 5, 1, PastoralColors.InkMuted)
            }
            CookBookDestination.Health -> {
                px(g, 3, 3, 4, 2, PastoralColors.Bark)
                px(g, 9, 3, 4, 2, PastoralColors.Bark)
                px(g, 2, 5, 12, 5, PastoralColors.Crimson)
                px(g, 4, 10, 8, 2, PastoralColors.Crimson)
                px(g, 6, 12, 4, 2, PastoralColors.Crimson)
                px(g, 4, 6, 2, 2, PastoralColors.Gold)
            }
            CookBookDestination.Profile, CookBookDestination.Login -> {
                px(g, 6, 2, 4, 4, PastoralColors.Bark)
                px(g, 7, 3, 2, 2, PastoralColors.Honey)
                px(g, 3, 8, 10, 6, PastoralColors.Bark)
                px(g, 4, 9, 8, 4, PastoralColors.Oak)
            }
        }
    }
}
