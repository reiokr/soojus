package ee.soojus.tv.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ee.soojus.tv.SoojusState
import ee.soojus.tv.ui.components.LoadingBlock
import ee.soojus.tv.ui.components.MetricCard
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.cop30d
import ee.soojus.tv.ui.energyToday
import ee.soojus.tv.ui.theme.SoojusHeat
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import ee.soojus.tv.util.forecastEnergy
import ee.soojus.tv.util.formatPrice
import ee.soojus.tv.util.formatValue
import java.time.LocalDate

@Composable
fun EnergyScreen(state: SoojusState) {
    val energy = state.energy
    val forecast = forecastEnergy(energy?.days ?: emptyList(), LocalDate.now(), state.price)

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        ScreenHeader(
            title = "Energia",
            subtitle = "Kompressori tarbimine · kulu on lihtne hinnang"
        )

        if (energy == null) {
            if (state.loading) LoadingBlock("Laadin energiaandmeid…")
            else Text(
                "Energiaandmeid ei õnnestunud laadida.",
                style = MaterialTheme.typography.bodyLarge,
                color = SoojusMuted
            )
            return@Column
        }

        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            MetricCard(
                label = "Täna",
                value = formatValue(state.energyToday(), "kWh", 1),
                hint = "Kompressori elekter",
                accent = SoojusWater,
                modifier = Modifier.weight(1f)
            )
            MetricCard(
                label = "Kuu algusest",
                value = formatValue(forecast?.monthKwh, "kWh", 1),
                hint = "${forecast?.elapsedDays ?: "—"} päeva",
                accent = SoojusTeal,
                modifier = Modifier.weight(1f)
            )
            MetricCard(
                label = "Kuu prognoos",
                value = formatValue(forecast?.forecastKwh, "kWh", 1),
                hint = forecast?.let { "Kuni ${it.daysInMonth}. kuupäevani" },
                accent = SoojusHeat,
                modifier = Modifier.weight(1f)
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            MetricCard(
                label = "Prognoositud kulu",
                value = forecast?.forecastCost?.let { formatValue(it, "€", 2) } ?: "—",
                hint = "Hinnanguline hind ${formatPrice(state.price)}",
                accent = SoojusHeat,
                modifier = Modifier.weight(1.2f)
            )
            MetricCard(
                label = "COP",
                value = formatValue(state.cop30d(), null, 1),
                hint = "Viimase 30 päeva keskmine",
                accent = SoojusTeal,
                modifier = Modifier.weight(1f)
            )
            MetricCard(
                label = "Ventilatsioon",
                value = formatValue(energy.ventilation?.kwh, "kWh", 1),
                hint = "30 päeva hinnang",
                accent = SoojusWater,
                modifier = Modifier.weight(1f)
            )
        }


    }
}
