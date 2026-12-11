package ee.soojus.tv.ui

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AcUnit
import androidx.compose.material.icons.outlined.BlurOn
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.Grain
import androidx.compose.material.icons.outlined.NightlightRound
import androidx.compose.material.icons.outlined.Thunderstorm
import androidx.compose.material.icons.outlined.WbCloudy
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import ee.soojus.tv.data.WeatherHourDto
import ee.soojus.tv.ui.theme.SoojusError
import ee.soojus.tv.ui.theme.SoojusHeat
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime

enum class WeatherKind { CLEAR, PARTLY, CLOUDY, FOG, DRIZZLE, RAIN, SNOW, STORM }

fun weatherKind(code: Int?): WeatherKind = when {
    code == null -> WeatherKind.CLOUDY
    code >= 95 -> WeatherKind.STORM
    code in listOf(71, 73, 75, 77, 85, 86) -> WeatherKind.SNOW
    code in listOf(51, 53, 55, 56, 57) -> WeatherKind.DRIZZLE
    code in listOf(61, 63, 65, 66, 67, 80, 81, 82) -> WeatherKind.RAIN
    code == 45 || code == 48 -> WeatherKind.FOG
    code == 3 -> WeatherKind.CLOUDY
    code == 2 -> WeatherKind.PARTLY
    else -> WeatherKind.CLEAR
}

fun weatherLabel(code: Int?): String = when (code) {
    0 -> "selge"
    1 -> "peamiselt selge"
    2 -> "vahelduva pilvisusega"
    3 -> "pilves"
    45 -> "udu"
    48 -> "härmatisudu"
    51 -> "kerge uduvihm"
    53 -> "uduvihm"
    55 -> "tihe uduvihm"
    56 -> "kerge jäine uduvihm"
    57 -> "jäine uduvihm"
    61 -> "kerge vihm"
    63 -> "vihm"
    65 -> "tugev vihm"
    66 -> "kerge jäine vihm"
    67 -> "jäine vihm"
    71 -> "kerge lumi"
    73 -> "lumi"
    75 -> "tugev lumi"
    77 -> "lumetera"
    80 -> "kerge hoovihm"
    81 -> "hoovihm"
    82 -> "tugev hoovihm"
    85 -> "lumehoog"
    86 -> "tugev lumehoog"
    95 -> "äike"
    96 -> "äike ja rahe"
    99 -> "tugev äike ja rahe"
    else -> "teadmata"
}

fun weatherLabelCap(code: Int?): String =
    weatherLabel(code).replaceFirstChar { it.uppercase() }

fun weatherIcon(kind: WeatherKind, isDay: Boolean?): ImageVector = when (kind) {
    WeatherKind.CLEAR -> if (isDay == false) Icons.Outlined.NightlightRound else Icons.Outlined.WbSunny
    WeatherKind.PARTLY -> Icons.Outlined.WbCloudy
    WeatherKind.CLOUDY -> Icons.Outlined.Cloud
    WeatherKind.FOG -> Icons.Outlined.BlurOn
    WeatherKind.DRIZZLE, WeatherKind.RAIN -> Icons.Outlined.Grain
    WeatherKind.SNOW -> Icons.Outlined.AcUnit
    WeatherKind.STORM -> Icons.Outlined.Thunderstorm
}

fun weatherAccent(kind: WeatherKind): Color = when (kind) {
    WeatherKind.CLEAR -> SoojusHeat
    WeatherKind.PARTLY -> SoojusTeal
    WeatherKind.CLOUDY -> SoojusMuted
    WeatherKind.FOG -> SoojusMuted
    WeatherKind.DRIZZLE, WeatherKind.RAIN -> SoojusWater
    WeatherKind.SNOW -> Color(0xFFBFE3FF)
    WeatherKind.STORM -> SoojusError
}

fun windLabel(ms: Double?): String = when {
    ms == null -> ""
    ms < 0.5 -> "tuulevaikus"
    ms < 3.4 -> "nõrk tuul"
    ms < 8 -> "mõõdukas tuul"
    ms < 13.9 -> "tugev tuul"
    ms < 20.8 -> "väga tugev tuul"
    else -> "torm"
}

fun pressureLabel(hpa: Double?): String = when {
    hpa == null -> ""
    hpa < 1000 -> "madal"
    hpa <= 1020 -> "normaalne"
    else -> "kõrge"
}

fun uvLabel(uv: Double?): String = when {
    uv == null -> ""
    uv < 3 -> "madal"
    uv < 6 -> "mõõdukas"
    uv < 8 -> "kõrge"
    uv < 11 -> "väga kõrge"
    else -> "äärmuslik"
}

fun visibilityLabel(meters: Double?): String = when {
    meters == null -> ""
    meters >= 10000 -> "väga hea"
    meters >= 4000 -> "hea"
    meters >= 1000 -> "kehv"
    else -> "väga kehv"
}

fun compassName(degrees: Double?): String {
    if (degrees == null) return ""
    val names = listOf(
        "põhjast", "kirdest", "idast", "kagust",
        "lõunast", "edelast", "läänest", "loodest"
    )
    val index = Math.round((((degrees % 360) + 360) % 360) / 45.0).toInt() % 8
    return names[index]
}

/** Kastepunkt Magnuse valemiga, °C. */
fun dewPoint(temp: Double?, humidity: Double?): Double? {
    if (temp == null || humidity == null || humidity <= 0) return null
    val a = 17.62
    val b = 243.12
    val g = Math.log(humidity / 100) + (a * temp) / (b + temp)
    return (b * g) / (a - g)
}

fun weatherClock(iso: String?): String =
    if (iso != null && iso.length >= 16) iso.substring(11, 16) else "—"

fun weatherDayName(date: String?, index: Int): String {
    if (index == 0) return "Täna"
    if (index == 1) return "Homme"
    val day = runCatching { LocalDate.parse(date) }.getOrNull() ?: return "—"
    return when (day.dayOfWeek) {
        DayOfWeek.MONDAY -> "E"
        DayOfWeek.TUESDAY -> "T"
        DayOfWeek.WEDNESDAY -> "K"
        DayOfWeek.THURSDAY -> "N"
        DayOfWeek.FRIDAY -> "R"
        DayOfWeek.SATURDAY -> "L"
        DayOfWeek.SUNDAY -> "P"
    }
}

fun daylightMinutes(sunrise: String?, sunset: String?): Long? = runCatching {
    val rise = LocalDateTime.parse(sunrise)
    val set = LocalDateTime.parse(sunset)
    Duration.between(rise, set).toMinutes().takeIf { it > 0 }
}.getOrNull()

fun durationText(minutes: Long?): String {
    if (minutes == null) return "—"
    val h = minutes / 60
    val m = minutes % 60
    return if (h > 0) "$h h $m min" else "$m min"
}

data class WeatherOutlook(
    val minTemp: Double,
    val minTime: String?,
    val maxTemp: Double,
    val maxTime: String?,
    val rainStart: String?,
    val rainTotal: Double
)

/** Järgmise 24 h kokkuvõte, sama loogika nagu veebirakenduses. */
fun weatherOutlook(hourly: List<WeatherHourDto>): WeatherOutlook? {
    val rows = hourly.filter { it.temperature != null }
    if (rows.isEmpty()) return null
    var min = rows.first()
    var max = rows.first()
    var total = 0.0
    for (row in rows) {
        if (row.temperature!! < min.temperature!!) min = row
        if (row.temperature!! > max.temperature!!) max = row
        total += row.precipitation ?: 0.0
    }
    val wet = rows.firstOrNull {
        (it.precipitation ?: 0.0) >= 0.1 || (it.rainChance ?: 0.0) >= 60.0
    }
    return WeatherOutlook(
        minTemp = min.temperature!!,
        minTime = min.time,
        maxTemp = max.temperature!!,
        maxTime = max.time,
        rainStart = wet?.time,
        rainTotal = Math.round(total * 10) / 10.0
    )
}
