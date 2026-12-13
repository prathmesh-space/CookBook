package com.cookbook.app.ui.theme

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.cookbook.app.R

@Immutable
object PastoralColors {
    val Meadow = Color(0xFFD6C191)
    val Parchment = Color(0xFFFCE7B2)
    val ParchmentHi = Color(0xFFFFF4D4)
    val Honey = Color(0xFFF6D79A)
    val SandSlot = Color(0xFFE2B572)
    val SandDeep = Color(0xFFCFA05E)

    val Oak = Color(0xFFB86624)
    val Cedar = Color(0xFFDC9142)
    val Mahogany = Color(0xFF6F2E0E)
    val Bark = Color(0xFF4A1F0A)
    val Ink = Color(0xFF3E1A08)
    val InkMuted = Color(0xFF7A421A)

    val Amber = Color(0xFFF4A925)
    val Gold = Color(0xFFFFD046)
    val Sage = Color(0xFF3EA332)
    val SageDeep = Color(0xFF006E02)
    val SageTint = Color(0xFFE3EED4)
    val Crimson = Color(0xFFA82419)
    val Blueberry = Color(0xFF3B7CC4)
    val Primary = Color(0xFF914802)
}

object PastoralFonts {
    val Sans = FontFamily(
        Font(R.font.plus_jakarta_sans_regular, FontWeight.Normal),
        Font(R.font.plus_jakarta_sans_regular, FontWeight.Medium),
        Font(R.font.plus_jakarta_sans_regular, FontWeight.SemiBold),
        Font(R.font.plus_jakarta_sans_regular, FontWeight.Bold),
    )

    val Display = FontFamily(
        Font(R.font.pixelify_sans_regular, FontWeight.Normal),
        Font(R.font.pixelify_sans_regular, FontWeight.SemiBold),
        Font(R.font.pixelify_sans_regular, FontWeight.Bold),
    )

    val Pixel = FontFamily(
        Font(R.font.silkscreen_regular, FontWeight.Normal),
        Font(R.font.silkscreen_bold, FontWeight.Bold),
    )
}

@Immutable
data class PastoralTypography(
    val displayTitle: TextStyle = TextStyle(
        fontFamily = PastoralFonts.Display,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        color = PastoralColors.Ink,
    ),
    val displayLabel: TextStyle = TextStyle(
        fontFamily = PastoralFonts.Display,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 18.sp,
        color = PastoralColors.Ink,
    ),
    val navLabel: TextStyle = TextStyle(
        fontFamily = PastoralFonts.Display,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
    ),
    val pixelTag: TextStyle = TextStyle(
        fontFamily = PastoralFonts.Pixel,
        fontWeight = FontWeight.Bold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        color = PastoralColors.Ink,
    ),
    val body: TextStyle = TextStyle(
        fontFamily = PastoralFonts.Sans,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        color = PastoralColors.Ink,
    ),
    val bodyMuted: TextStyle = TextStyle(
        fontFamily = PastoralFonts.Sans,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        color = PastoralColors.InkMuted,
    ),
)

val LocalPastoralTypography = staticCompositionLocalOf { PastoralTypography() }

@Composable
fun PastoralLedgerTheme(
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(
        LocalPastoralTypography provides PastoralTypography(),
        content = content,
    )
}
