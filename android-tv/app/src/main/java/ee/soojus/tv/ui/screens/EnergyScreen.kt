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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.unit.dp
import ee.soojus.tv.SoojusState
import ee.soojus.tv.data.EnergyDayDto
import ee.soojus.tv.ui.components.LoadingBlock
import ee.soojus.tv.ui.components.MetricCard
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.components.focusBorder
import ee.soojus.tv.ui.cop30d
import ee.soojus.tv.ui.energyToday
import ee.soojus.tv.ui.theme.SoojusBackground
import ee.soojus.tv.ui.theme.SoojusHeat
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import ee.soojus.tv.util.forecastEnergy
import ee.soojus.tv.util.formatDay
import ee.soojus.tv.util.formatNumber
import ee.soojus.tv.util.formatPrice
import ee.soojus.tv.util.formatValue
import java.time.LocalDate

@Composable
fun EnergyScreen(state: SoojusState) {
    val energy = state.energy
    val forecast = forecastEnergy(energy?.days ?: emptyList(), LocalDate.now(), state.price)
    var tab by rememberSaveable { mutableStateOf(0) }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        ScreenHeader(
            title = "Energia",
            subtitle = "Kompressori tarbimine · kulu on lihtne hinnang"
        )

        if (energy == null) {
            if (state.loading) LoadingBlock("Laadin energiaandmeid…")
            else Text(
                state.error ?: "Energiaandmeid ei õnnestunud laadida.",
                style = MaterialTheme.typography.bodyLarge,
                color = SoojusMuted
            )
            return@Column
        }

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            EnergyTab(
                text = "Ülevaade",
                selected = tab == 0,
                onClick = { tab = 0 },
                last = false
            )
            EnergyTab(
                text = "Viimased 7 päeva",
                selected = tab == 1,
                onClick = { tab = 1 },
                last = true
            )
        }

        if (tab == 0) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    MetricCard(
                        label = "Täna",
                        value = formatValue(state.energyToday(), "kWh", 1),
                        hint = "Kompressori elekter",
                        accent = SoojusWater,
                        modifier = Modifier.weight(1f),
                        compact = true
                    )
                    MetricCard(
                        label = "Kuu algusest",
                        value = formatValue(forecast?.monthKwh, "kWh", 1),
                        hint = "${forecast?.elapsedDays ?: "—"} päeva",
                        accent = SoojusTeal,
                        modifier = Modifier.weight(1f),
                        compact = true
                    )
                    MetricCard(
                        label = "Kuu prognoos",
                        value = formatValue(forecast?.forecastKwh, "kWh", 1),
                        hint = forecast?.let { "Kuni ${it.daysInMonth}. kuupäevani" },
                        accent = SoojusHeat,
                        modifier = Modifier.weight(1f),
                        compact = true
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    MetricCard(
                        label = "Prognoositud kulu",
                        value = forecast?.forecastCost?.let { formatValue(it, "€", 2) } ?: "—",
                        hint = "Hinnanguline hind ${formatPrice(state.price)}",
                        accent = SoojusHeat,
                        modifier = Modifier.weight(1.2f),
                        compact = true
                    )
                    MetricCard(
                        label = "COP",
                        value = formatValue(state.cop30d(), null, 1),
                        hint = "Viimase 30 päeva keskmine",
                        accent = SoojusTeal,
                        modifier = Modifier.weight(1f),
                        compact = true
                    )
                    MetricCard(
                        label = "Ventilatsioon",
                        value = formatValue(energy.ventilation?.kwh, "kWh", 1),
                        hint = "30 päeva hinnang",
                        accent = SoojusWater,
                        modifier = Modifier.weight(1f),
                        compact = true
                    )
                }
            }
        } else {
            DailyEnergyChart(energy.days)
            Text(
                "Tarbimine pärineb energia päevaandmetest. Kuluprognoos on lihtne hinnang, " +
                    "täpne tariif ja arve on veebirakenduses.",
                style = MaterialTheme.typography.bodyMedium,
                color = SoojusMuted
            )
        }
    }
}

@Composable
private fun EnergyTab(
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

@Composable
private fun DailyEnergyChart(days: List<EnergyDayDto>) {
    val week = days.sortedBy { it.day }.takeLast(7)
    val max = week.maxOfOrNull { it.electricKwh ?: 0.0 }?.coerceAtLeast(0.1) ?: 0.1
    val total = week.sumOf { it.electricKwh ?: 0.0 }
    val today = LocalDate.now().toString()

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Column(modifier = Modifier.padding(22.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        "VIIMASE 7 PÄEVA ELEKTER",
                        style = MaterialTheme.typography.labelMedium,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "Kompressori ööpäevane tarbimine",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted
                    )
                }
                Text(
                    "Kokku ${formatValue(total, "kWh", 1)}",
                    style = MaterialTheme.typography.titleMedium,
                    color = SoojusTeal
                )
            }
            Spacer(Modifier.height(14.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(180.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                week.forEach { day ->
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight(),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            formatNumber(day.electricKwh, 1),
                            style = MaterialTheme.typography.labelMedium,
                            color = SoojusWater
                        )
                        Spacer(Modifier.height(4.dp))
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth(),
                            contentAlignment = Alignment.BottomCenter
                        ) {
                            val fraction = ((day.electricKwh ?: 0.0) / max)
                                .toFloat()
                                .coerceIn(0.03f, 1f)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(0.6f)
                                    .fillMaxHeight(fraction)
                                    .clip(RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp))
                                    .background(
                                        if (day.day == today) SoojusTeal
                                        else SoojusWater.copy(alpha = 0.7f)
                                    )
                            )
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            formatDay(day.day),
                            style = MaterialTheme.typography.labelMedium,
                            color = SoojusMuted
                        )
                    }
                }
            }
        }
    }
}
