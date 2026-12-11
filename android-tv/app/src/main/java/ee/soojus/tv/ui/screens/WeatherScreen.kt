package ee.soojus.tv.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.WaterDrop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ee.soojus.tv.SoojusState
import ee.soojus.tv.data.WeatherDayDto
import ee.soojus.tv.data.WeatherDto
import ee.soojus.tv.data.WeatherHourDto
import ee.soojus.tv.data.WeatherViewDto
import ee.soojus.tv.ui.components.ErrorBanner
import ee.soojus.tv.ui.components.LoadingBlock
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.components.focusBorder
import ee.soojus.tv.ui.compassName
import ee.soojus.tv.ui.daylightMinutes
import ee.soojus.tv.ui.dewPoint
import ee.soojus.tv.ui.durationText
import ee.soojus.tv.ui.pressureLabel
import ee.soojus.tv.ui.theme.SoojusBackground
import ee.soojus.tv.ui.theme.SoojusHeat
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import ee.soojus.tv.ui.uvLabel
import ee.soojus.tv.ui.visibilityLabel
import ee.soojus.tv.ui.weatherAccent
import ee.soojus.tv.ui.weatherClock
import ee.soojus.tv.ui.weatherDayName
import ee.soojus.tv.ui.weatherIcon
import ee.soojus.tv.ui.weatherKind
import ee.soojus.tv.ui.weatherLabelCap
import ee.soojus.tv.ui.weatherOutlook
import ee.soojus.tv.ui.windLabel
import ee.soojus.tv.ui.WeatherOutlook
import ee.soojus.tv.ui.outdoor
import ee.soojus.tv.util.formatDay
import ee.soojus.tv.util.formatNumber
import ee.soojus.tv.util.formatTimestamp
import ee.soojus.tv.util.formatValue
import kotlin.math.abs
import kotlin.math.roundToInt

@Composable
fun WeatherScreen(state: SoojusState, onRefresh: () -> Unit) {
    val view = state.weather
    val weather = view?.weather
    var tab by rememberSaveable { mutableStateOf(0) }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        ScreenHeader(
            title = "Ilm",
            subtitle = when {
                view == null -> "Open-Meteo prognoos"
                else -> buildString {
                    append(view.location?.name ?: "Asukoht")
                    append(" · uuendatud ")
                    append(formatTimestamp(view.fetchedAt))
                    if (view.stale || view.error != null) append(" · vananenud")
                }
            }
        )

        if (weather == null) {
            if (state.loading) {
                LoadingBlock("Laadin ilmateadet…")
            } else {
                ErrorBanner(
                    view?.error ?: state.error ?: "Ilmaandmeid ei õnnestunud laadida.",
                    onRetry = onRefresh
                )
            }
            return@Column
        }

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            WeatherTab(
                text = "Praegu",
                selected = tab == 0,
                onClick = { tab = 0 },
                last = false
            )
            WeatherTab(
                text = "Prognoos",
                selected = tab == 1,
                onClick = { tab = 1 },
                last = false
            )
            WeatherTab(
                text = "Üksikasjad",
                selected = tab == 2,
                onClick = { tab = 2 },
                last = true
            )
        }

        when (tab) {
            0 -> CurrentWeather(weather, view, state)
            1 -> ForecastWeather(weather)
            else -> DetailsWeather(weather)
        }
    }
}

@Composable
private fun CurrentWeather(
    weather: WeatherDto,
    view: WeatherViewDto,
    state: SoojusState
) {
    val kind = weatherKind(weather.code)
    val accent = weatherAccent(kind)
    val today = weather.days.firstOrNull()
    val outlook = weatherOutlook(weather.hourly)
    val dew = dewPoint(weather.temperature, weather.humidity)
    val sensor = state.outdoor()
    val mismatch = sensor != null && weather.temperature != null &&
        abs(sensor - weather.temperature) >= 3.0

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(96.dp)
                    .clip(CircleShape)
                    .background(accent.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    weatherIcon(kind, weather.isDay),
                    contentDescription = weatherLabelCap(weather.code),
                    tint = accent,
                    modifier = Modifier.size(60.dp)
                )
            }
            Spacer(Modifier.width(18.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        Icons.Outlined.Map,
                        contentDescription = null,
                        tint = SoojusMuted,
                        modifier = Modifier.size(15.dp)
                    )
                    Spacer(Modifier.width(5.dp))
                    Text(
                        view.location?.name ?: "Asukoht",
                        style = MaterialTheme.typography.labelMedium,
                        color = SoojusMuted
                    )
                    if (mismatch) {
                        Spacer(Modifier.width(10.dp))
                        Text(
                            "pumba andur ${formatValue(sensor, "°C", 1)}",
                            style = MaterialTheme.typography.labelMedium,
                            color = SoojusHeat
                        )
                    }
                }
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        formatNumber(weather.temperature, 1),
                        style = MaterialTheme.typography.displayMedium,
                        color = accent
                    )
                    Text(
                        " °C",
                        style = MaterialTheme.typography.titleLarge,
                        color = accent.copy(alpha = 0.8f),
                        modifier = Modifier.padding(bottom = 7.dp)
                    )
                    Spacer(Modifier.width(18.dp))
                    Column(modifier = Modifier.padding(bottom = 3.dp)) {
                        Text(
                            weatherLabelCap(weather.code),
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            "tuntub nagu ${formatValue(weather.feelsLike, "°C", 1)}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = SoojusMuted
                        )
                        if (today != null) {
                            Text(
                                "Täna ${formatNumber(today.min, 0)}° … ${formatNumber(today.max, 0)}°",
                                style = MaterialTheme.typography.bodyMedium,
                                color = SoojusMuted
                            )
                        }
                    }
                }
                if (outlook != null) {
                    Spacer(Modifier.height(3.dp))
                    Text(
                        outlookText(outlook),
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }

    Spacer(Modifier.height(12.dp))

    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        WeatherTile(
            label = "TUUL",
            value = "${formatNumber(weather.wind, 1)} m/s",
            detail = "${windLabel(weather.wind)} · ${formatNumber(weather.gust, 0)} m/s",
            accent = SoojusWater,
            modifier = Modifier.weight(1f)
        )
        WeatherTile(
            label = "NIISKUS",
            value = formatValue(weather.humidity, "%", 0),
            detail = if (dew != null) "kastepunkt ${formatValue(dew, "°C", 1)}" else "—",
            accent = SoojusTeal,
            modifier = Modifier.weight(1f)
        )
        WeatherTile(
            label = "ÕHURÕHK",
            value = formatValue(weather.pressure, "hPa", 0),
            detail = pressureLabel(weather.pressure),
            accent = SoojusHeat,
            modifier = Modifier.weight(1f)
        )
        WeatherTile(
            label = "SADEMED",
            value = formatValue(weather.precipitation, "mm", 1),
            detail = if (today != null) {
                "täna ${formatValue(today.precipitation, "mm", 1)} · " +
                    "${today.rainChance?.roundToInt() ?: "—"}%"
            } else "praegu",
            accent = SoojusWater,
            modifier = Modifier.weight(1f)
        )
    }
}

@Composable
private fun DetailsWeather(weather: WeatherDto) {
    val today = weather.days.firstOrNull()
    val dew = dewPoint(weather.temperature, weather.humidity)
    val light = daylightMinutes(today?.sunrise, today?.sunset)

    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        WeatherTile(
            label = "TUUL",
            value = "${formatNumber(weather.wind, 1)} m/s",
            detail = "${windLabel(weather.wind)} · ${compassName(weather.windDirection)}",
            accent = SoojusWater,
            modifier = Modifier.weight(1f).height(150.dp)
        )
        WeatherTile(
            label = "NIISKUS",
            value = formatValue(weather.humidity, "%", 0),
            detail = if (dew != null) "kastepunkt ${formatValue(dew, "°C", 1)}" else "—",
            accent = SoojusTeal,
            modifier = Modifier.weight(1f).height(150.dp)
        )
        WeatherTile(
            label = "ÕHURÕHK",
            value = formatValue(weather.pressure, "hPa", 0),
            detail = pressureLabel(weather.pressure),
            accent = SoojusHeat,
            modifier = Modifier.weight(1f).height(150.dp)
        )
        WeatherTile(
            label = "SADEMED",
            value = formatValue(weather.precipitation, "mm", 1),
            detail = if (today != null) {
                "täna ${formatValue(today.precipitation, "mm", 1)} · " +
                    "${today.rainChance?.roundToInt() ?: "—"}%"
            } else "praegu",
            accent = SoojusWater,
            modifier = Modifier.weight(1f).height(150.dp)
        )
    }

    Spacer(Modifier.height(12.dp))

    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        WeatherTile(
            label = "PÄIKE",
            value = durationText(light),
            detail = "tõus ${weatherClock(today?.sunrise)} · loojang ${weatherClock(today?.sunset)}",
            accent = SoojusHeat,
            modifier = Modifier.weight(1f).height(150.dp)
        )
        WeatherTile(
            label = "UV-INDEKS",
            value = formatValue(today?.uv, null, 1),
            detail = uvLabel(today?.uv),
            accent = SoojusHeat,
            modifier = Modifier.weight(1f).height(150.dp)
        )
        WeatherTile(
            label = "PILVISUS",
            value = formatValue(weather.cloud, "%", 0),
            detail = "nähtavus ${formatNumber(weather.visibility?.div(1000), 0)} km " +
                "(${visibilityLabel(weather.visibility)})",
            accent = SoojusMuted,
            modifier = Modifier.weight(1f).height(150.dp)
        )
        WeatherTile(
            label = "LUMI",
            value = if ((weather.snowDepth ?: 0.0) > 0.005) {
                "${formatNumber((weather.snowDepth ?: 0.0) * 100, 0)} cm"
            } else "—",
            detail = if ((weather.snowfall ?: 0.0) > 0.0) {
                "lumesadu ${formatValue(weather.snowfall, "cm", 1)}"
            } else "lumikate puudub",
            accent = SoojusWater,
            modifier = Modifier.weight(1f).height(150.dp)
        )
    }
}

@Composable
private fun WeatherTile(
    label: String,
    value: String,
    detail: String,
    accent: Color,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(
                label,
                style = MaterialTheme.typography.labelMedium,
                color = SoojusMuted
            )
            Spacer(Modifier.height(6.dp))
            Text(
                value,
                style = MaterialTheme.typography.titleLarge,
                color = accent,
                maxLines = 1
            )
            Spacer(Modifier.height(4.dp))
            Text(
                detail,
                style = MaterialTheme.typography.bodyMedium,
                color = SoojusMuted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun ForecastWeather(weather: WeatherDto) {
    val hourly = weather.hourly.take(12)
    val days = weather.days.take(7)

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                "JÄRGMISED 12 TUNDI",
                style = MaterialTheme.typography.labelMedium,
                color = SoojusMuted
            )
            Spacer(Modifier.height(6.dp))
            if (hourly.isEmpty()) {
                Text(
                    "Tunniprognoos puudub.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = SoojusMuted
                )
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(96.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    hourly.forEachIndexed { index, hour ->
                        HourCell(hour, index, Modifier.weight(1f))
                    }
                }
            }
        }
    }

    Spacer(Modifier.height(12.dp))

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                "7 PÄEVA PROGNOOS",
                style = MaterialTheme.typography.labelMedium,
                color = SoojusMuted
            )
            Spacer(Modifier.height(6.dp))
            if (days.isEmpty()) {
                Text(
                    "Päevaprognoos puudub.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = SoojusMuted
                )
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(116.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    days.forEachIndexed { index, day ->
                        DayCell(day, index, Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun HourCell(hour: WeatherHourDto, index: Int, modifier: Modifier = Modifier) {
    val kind = weatherKind(hour.code)
    val accent = weatherAccent(kind)
    Column(
        modifier = modifier.fillMaxHeight(),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            if (index == 0) "Nüüd" else weatherClock(hour.time),
            style = MaterialTheme.typography.labelMedium,
            color = if (index == 0) SoojusTeal else SoojusMuted,
            maxLines = 1
        )
        Spacer(Modifier.height(2.dp))
        Icon(
            weatherIcon(kind, hour.isDay),
            contentDescription = weatherLabelCap(hour.code),
            tint = accent,
            modifier = Modifier.size(20.dp)
        )
        Spacer(Modifier.height(2.dp))
        Text(
            "${formatNumber(hour.temperature, 0)}°",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1
        )
        Spacer(Modifier.height(2.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                Icons.Outlined.WaterDrop,
                contentDescription = null,
                tint = if ((hour.rainChance ?: 0.0) >= 10) SoojusWater else SoojusMuted,
                modifier = Modifier.size(11.dp)
            )
            Spacer(Modifier.width(2.dp))
            Text(
                if (hour.rainChance != null) "${hour.rainChance.roundToInt()}%"
                else formatValue(hour.precipitation, "mm", 1),
                style = MaterialTheme.typography.labelMedium,
                color = SoojusMuted,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun DayCell(day: WeatherDayDto, index: Int, modifier: Modifier = Modifier) {
    val kind = weatherKind(day.code)
    val accent = weatherAccent(kind)
    Column(
        modifier = modifier.fillMaxHeight(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Top
    ) {
        Text(
            weatherDayName(day.date, index),
            style = MaterialTheme.typography.labelLarge,
            color = if (index == 0) SoojusTeal else MaterialTheme.colorScheme.onSurface,
            maxLines = 1
        )
        Text(
            formatDay(day.date),
            style = MaterialTheme.typography.labelMedium,
            color = SoojusMuted,
            maxLines = 1
        )
        Spacer(Modifier.height(2.dp))
        Icon(
            weatherIcon(kind, true),
            contentDescription = weatherLabelCap(day.code),
            tint = accent,
            modifier = Modifier.size(22.dp)
        )
        Spacer(Modifier.height(4.dp))
        Row(verticalAlignment = Alignment.Bottom) {
            Text(
                "${formatNumber(day.max, 0)}°",
                style = MaterialTheme.typography.titleMedium,
                color = SoojusHeat,
                maxLines = 1
            )
            Text(
                " / ${formatNumber(day.min, 0)}°",
                style = MaterialTheme.typography.bodyMedium,
                color = SoojusMuted,
                maxLines = 1
            )
        }
        Spacer(Modifier.height(2.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                Icons.Outlined.WaterDrop,
                contentDescription = null,
                tint = if ((day.rainChance ?: 0.0) >= 10) SoojusWater else SoojusMuted,
                modifier = Modifier.size(11.dp)
            )
            Spacer(Modifier.width(2.dp))
            Text(
                if (day.rainChance != null) "${day.rainChance.roundToInt()}%"
                else formatValue(day.precipitation, "mm", 1),
                style = MaterialTheme.typography.labelMedium,
                color = SoojusMuted,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun WeatherTab(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    last: Boolean
) {
    var focused by remember { mutableStateOf(false) }
    Button(
        onClick = onClick,
        modifier = Modifier
            .height(48.dp)
            .focusProperties {
                up = FocusRequester.Cancel
                down = FocusRequester.Cancel
                if (last) right = FocusRequester.Cancel
            }
            .onFocusChanged { focused = it.isFocused }
            .then(focusBorder(focused)),
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (selected) SoojusTeal else MaterialTheme.colorScheme.surface,
            contentColor = if (selected) SoojusBackground else MaterialTheme.colorScheme.onSurface
        ),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 8.dp)
    ) {
        Text(text, style = MaterialTheme.typography.labelLarge)
    }
}

private fun outlookText(outlook: WeatherOutlook): String {
    val min = formatNumber(outlook.minTemp, 0)
    val max = formatNumber(outlook.maxTemp, 0)
    val minTime = weatherClock(outlook.minTime)
    val maxTime = weatherClock(outlook.maxTime)
    val rain = if (outlook.rainStart != null) {
        "Sadu alates ${weatherClock(outlook.rainStart)} (${formatNumber(outlook.rainTotal, 1)} mm)."
    } else {
        "Sadu lähitundidel ei ole."
    }
    return "24 h: külmim $min° kell $minTime, soojim $max° kell $maxTime. $rain"
}
