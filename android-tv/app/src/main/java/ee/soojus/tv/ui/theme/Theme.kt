package ee.soojus.tv.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val SoojusBackground = Color(0xFF0B171B)
val SoojusSurface = Color(0xFF13262C)
val SoojusSurfaceHigh = Color(0xFF1C343B)
val SoojusTeal = Color(0xFF6FE0C8)
val SoojusHeat = Color(0xFFFFB36B)
val SoojusWater = Color(0xFF7FC4FF)
val SoojusInk = Color(0xFFE7F0F2)
val SoojusMuted = Color(0xFFA8BDC1)
val SoojusError = Color(0xFFFF8A80)
val SoojusOk = Color(0xFF8EE6A8)

private val colors = darkColorScheme(
    primary = SoojusTeal,
    onPrimary = Color(0xFF003731),
    primaryContainer = Color(0xFF174C46),
    onPrimaryContainer = Color(0xFFA9F2E6),
    secondary = SoojusHeat,
    onSecondary = Color(0xFF3B1F00),
    tertiary = SoojusWater,
    onTertiary = Color(0xFF00243B),
    background = SoojusBackground,
    onBackground = SoojusInk,
    surface = SoojusSurface,
    onSurface = SoojusInk,
    surfaceVariant = SoojusSurfaceHigh,
    onSurfaceVariant = SoojusMuted,
    outline = Color(0xFF35525A),
    error = SoojusError,
    onError = Color(0xFF3B0000)
)

private val typography = Typography(
    displayLarge = TextStyle(fontSize = 64.sp, lineHeight = 70.sp, fontWeight = FontWeight.Bold),
    displayMedium = TextStyle(fontSize = 44.sp, lineHeight = 50.sp, fontWeight = FontWeight.Bold),
    headlineLarge = TextStyle(fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.SemiBold),
    headlineMedium = TextStyle(fontSize = 32.sp, lineHeight = 38.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 21.sp, lineHeight = 27.sp, fontWeight = FontWeight.Medium),
    bodyLarge = TextStyle(fontSize = 20.sp, lineHeight = 27.sp),
    bodyMedium = TextStyle(fontSize = 17.sp, lineHeight = 23.sp),
    labelLarge = TextStyle(fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.Medium)
)

@Composable
fun SoojusTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = colors,
        typography = typography,
        content = content
    )
}
