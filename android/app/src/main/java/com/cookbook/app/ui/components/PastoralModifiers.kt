package com.cookbook.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.cookbook.app.ui.theme.LocalPastoralTypography
import com.cookbook.app.ui.theme.PastoralColors
import kotlin.math.roundToInt

private val LedgerCorner = RoundedCornerShape(2.dp)

fun Modifier.oakBevel(): Modifier = this
    .background(PastoralColors.Oak, LedgerCorner)
    .border(2.dp, PastoralColors.Bark, LedgerCorner)
    .drawBehind {
        val trim = 2.dp.toPx()
        // Top & left cedar highlight
        drawRect(PastoralColors.Cedar, Offset.Zero, Size(size.width, trim))
        drawRect(PastoralColors.Cedar, Offset.Zero, Size(trim, size.height))
        // Bottom & right mahogany shadow
        drawRect(PastoralColors.Mahogany, Offset(0f, size.height - trim), Size(size.width, trim))
        drawRect(PastoralColors.Mahogany, Offset(size.width - trim, 0f), Size(trim, size.height))
    }

fun Modifier.recessedSlot(): Modifier = this
    .background(PastoralColors.SandSlot, LedgerCorner)
    .border(2.dp, PastoralColors.Bark, LedgerCorner)
    .drawBehind {
        val bevel = 2.dp.toPx()
        drawRect(
            color = PastoralColors.Mahogany.copy(alpha = 0.28f),
            topLeft = Offset.Zero,
            size = Size(size.width, bevel),
        )
        drawRect(
            color = PastoralColors.Mahogany.copy(alpha = 0.28f),
            topLeft = Offset.Zero,
            size = Size(bevel, size.height),
        )
    }

fun Modifier.scrollRibbon(): Modifier = this
    .background(PastoralColors.ParchmentHi, LedgerCorner)
    .border(2.dp, PastoralColors.Bark, LedgerCorner)
    .drawBehind {
        val bevel = 2.dp.toPx()
        drawRect(PastoralColors.Honey, Offset(0f, size.height - bevel), Size(size.width, bevel))
    }

fun Modifier.walnutPlaque(): Modifier = this
    .background(PastoralColors.Mahogany, LedgerCorner)
    .border(2.dp, PastoralColors.Bark, LedgerCorner)
    .drawBehind {
        val bevel = 2.dp.toPx()
        drawRect(
            color = PastoralColors.Cedar.copy(alpha = 0.22f),
            topLeft = Offset.Zero,
            size = Size(size.width, bevel),
        )
    }

@Composable
fun PixelKeycap(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    containerColor: Color = PastoralColors.ParchmentHi,
    contentPadding: PaddingValues = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
    content: @Composable RowScope.() -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val lipDp: Dp = if (pressed && enabled) 1.dp else 3.dp
    val yOffsetDp: Dp = if (pressed && enabled) 2.dp else 0.dp

    Box(
        modifier = modifier
            .padding(bottom = 3.dp)
            .offset { IntOffset(0, yOffsetDp.toPx().roundToInt()) }
            .drawBehind {
                val lipPx = lipDp.toPx()
                drawRect(
                    color = PastoralColors.Bark,
                    topLeft = Offset(0f, size.height),
                    size = Size(size.width, lipPx),
                )
            }
            .clip(LedgerCorner)
            .background(if (enabled) containerColor else PastoralColors.SandSlot)
            .border(2.dp, PastoralColors.Bark, LedgerCorner)
            .clickable(
                enabled = enabled,
                interactionSource = interactionSource,
                indication = null,
                onClick = onClick,
            )
            .padding(contentPadding),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
            content = content,
        )
    }
}

@Composable
fun PastoralLedgerCard(
    modifier: Modifier = Modifier,
    backgroundColor: Color = PastoralColors.ParchmentHi,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(backgroundColor, LedgerCorner)
            .border(2.dp, PastoralColors.Bark, LedgerCorner)
            .padding(16.dp),
        content = content,
    )
}

@Composable
fun PastoralTextField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    visualTransformation: VisualTransformation = VisualTransformation.None,
) {
    val typography = LocalPastoralTypography.current
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = singleLine,
        keyboardOptions = keyboardOptions,
        visualTransformation = visualTransformation,
        textStyle = typography.body.merge(TextStyle(color = PastoralColors.Ink)),
        cursorBrush = SolidColor(PastoralColors.Bark),
        modifier = modifier
            .fillMaxWidth()
            .recessedSlot()
            .padding(horizontal = 12.dp, vertical = 12.dp),
        decorationBox = { innerTextField ->
            Box(contentAlignment = Alignment.CenterStart) {
                if (value.isEmpty()) {
                    androidx.compose.foundation.text.BasicText(
                        text = placeholder,
                        style = typography.bodyMuted,
                    )
                }
                innerTextField()
            }
        },
    )
}
