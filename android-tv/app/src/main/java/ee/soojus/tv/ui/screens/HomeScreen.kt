package ee.soojus.tv.ui.screens

import androidx.compose.ui.focus.focusProperties
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.unit.dp
import ee.soojus.tv.SoojusState
import ee.soojus.tv.ui.alertBadgeCount
import ee.soojus.tv.ui.buffer
import ee.soojus.tv.ui.compressorOn
import ee.soojus.tv.ui.components.ErrorBanner
import ee.soojus.tv.ui.components.LoadingBlock
import ee.soojus.tv.ui.components.MetricCard
import ee.soojus.tv.ui.components.PrimaryButton
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.components.StatusPill
import ee.soojus.tv.ui.cop30d
import ee.soojus.tv.ui.dataSource
import ee.soojus.tv.ui.dhw
import ee.soojus.tv.ui.dhwTarget
import ee.soojus.tv.ui.energyToday
import ee.soojus.tv.ui.indoor
import ee.soojus.tv.ui.outdoor
import ee.soojus.tv.ui.outdoorAverage
import ee.soojus.tv.ui.powerKw
import ee.soojus.tv.ui.recentPumpError
import ee.soojus.tv.ui.returnTemp
import ee.soojus.tv.ui.supply
import ee.soojus.tv.ui.theme.SoojusError
import ee.soojus.tv.ui.theme.SoojusHeat
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import ee.soojus.tv.ui.weatherLabel
import ee.soojus.tv.util.formatNumber
import ee.soojus.tv.util.formatTime
import ee.soojus.tv.util.formatTimestamp
import ee.soojus.tv.util.formatValue

@Composable
fun HomeScreen(state: SoojusState, onRefresh: () -> Unit) {
    val stale = state.staleData || (state.lastUpdated?.let {
        System.currentTimeMillis() - it > state.refreshSeconds * 2000L
    } ?: false)
    val online = state.lastUpdated != null
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(end = 8.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        ScreenHeader(
            title = "Kodu",
            subtitle = buildString {
                val weather = state.weather?.weather
                if (weather?.temperature != null) {
                    append(state.weather?.location?.name ?: "Ilm")
                    append(" ")
                    append(formatNumber(weather.temperature, 1))
                    append("° · ")
                    append(weatherLabel(weather.code))
                    append(" · uuendatud ")
                    append(formatTimestamp(state.lastUpdated))
                } else {
                    append("Viimati uuendatud ${formatTimestamp(state.lastUpdated)}")
                    append(" · ${state.dataSource()}")
                }
            },
            action = {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    StatusPill(
                        online = online,
                        stale = stale,
                        text = when {
                            !online -> "Ühendus puudub"
                            stale -> "Andmed vanad"
                            else -> "Võrgus"
                        }
                    )
                    PrimaryButton(
                        "Värskenda",
                        onRefresh,
                        icon = Icons.Outlined.Refresh,
                        modifier = Modifier.focusProperties {
                            up = FocusRequester.Cancel
                            down = FocusRequester.Cancel
                        }
                    )
                }
            }
        )

        if (state.error != null) {
            ErrorBanner(state.error, onRetry = onRefresh)
        }

        val alerts = state.alertBadgeCount()
        val pumpError = state.recentPumpError()
        if (alerts > 0) {
            ErrorBanner("Aktiivseid teateid: $alerts. Vaata „Häired“ lehte.")
        } else if (pumpError != null) {
            ErrorBanner(
                "Pumba viimane viga ${pumpError.code ?: ""}: ${pumpError.name ?: "tundmatu viga"} " +
                    "kell ${formatTime(pumpError.time)}."
            )
        }

        if (state.loading && state.lastUpdated == null) {
            LoadingBlock("Laadin soojuspumba andmeid…")
            return@Column
        }

        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            MetricCard(
                label = "Väljas",
                value = formatNumber(state.outdoor(), 1),
                unit = "°C",
                hint = state.outdoorAverage()?.let { "Keskmine ${formatValue(it, "°C", 1)}" },
                accent = SoojusWater,
                modifier = Modifier.weight(1f)
            )
            MetricCard(
                label = "Toas",
                value = formatNumber(state.indoor(), 1),
                unit = "°C",
                hint = "Ventilatsiooni väljatõmme",
                accent = SoojusTeal,
                modifier = Modifier.weight(1f)
            )
            MetricCard(
                label = "Tarbevesi",
                value = formatNumber(state.dhw(), 1),
                unit = "°C",
                hint = "Siht ${formatValue(state.dhwTarget(), "°C", 1)}",
                accent = SoojusHeat,
                modifier = Modifier.weight(1f)
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            MetricCard(
                label = "Kompressor",
                value = if (state.compressorOn()) "Töötab" else "Seisab",
                hint = state.powerKw()?.let { "Soojusvõimsus ${formatValue(it, "kW", 2)}" },
                accent = if (state.compressorOn()) SoojusTeal else SoojusMuted,
                modifier = Modifier.weight(1f)
            )
            MetricCard(
                label = "Küte",
                value = formatNumber(state.supply(), 1),
                unit = "°C",
                hint = "Tagasivool ${formatValue(state.returnTemp(), "°C", 1)}",
                accent = SoojusHeat,
                modifier = Modifier.weight(1f)
            )
            MetricCard(
                label = "Akupaak",
                value = formatNumber(state.buffer(), 1),
                unit = "°C",
                accent = SoojusWater,
                modifier = Modifier.weight(1f)
            )
        }


    }
}
