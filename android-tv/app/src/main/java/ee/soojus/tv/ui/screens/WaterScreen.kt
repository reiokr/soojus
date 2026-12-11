package ee.soojus.tv.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ee.soojus.tv.SoojusState
import ee.soojus.tv.ui.components.InfoRow
import ee.soojus.tv.ui.components.ProgressLine
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.dhw
import ee.soojus.tv.ui.dhwTarget
import ee.soojus.tv.ui.theme.SoojusHeat
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import ee.soojus.tv.util.formatNumber
import ee.soojus.tv.util.formatValue

@Composable
fun WaterScreen(state: SoojusState) {
    val temp = state.dhw()
    val target = state.dhwTarget()
    val fraction = if (temp != null && target != null && target > 0) (temp / target).toFloat() else 0f

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        ScreenHeader(
            title = "Tarbevesi",
            subtitle = "Sooja vee temperatuur, siht ja tsirkulatsioon"
        )

        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Surface(
                modifier = Modifier.weight(1.25f),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface
            ) {
                Column(modifier = Modifier.padding(24.dp)) {
                    Text(
                        "TARBEVESI",
                        style = MaterialTheme.typography.labelMedium,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text(
                            formatNumber(temp, 1),
                            style = MaterialTheme.typography.displayMedium,
                            color = SoojusHeat
                        )
                        Spacer(Modifier.height(0.dp))
                        Text(
                            " °C",
                            style = MaterialTheme.typography.titleLarge,
                            color = SoojusHeat.copy(alpha = 0.8f),
                            modifier = Modifier.padding(bottom = 8.dp)
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Siht ${formatValue(target, "°C", 1)} · ${(fraction * 100).toInt()}%",
                        style = MaterialTheme.typography.bodyLarge,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(16.dp))
                    ProgressLine(fraction = fraction, color = SoojusHeat)
                }
            }

            Surface(
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface
            ) {
                Column(modifier = Modifier.padding(24.dp)) {
                    Text(
                        "TSIRKULATSIOON",
                        style = MaterialTheme.typography.labelMedium,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(12.dp))
                    val circulation = state.circulation
                    if (circulation?.configured == true) {
                        InfoRow("Programm", circulation.mode ?: "—")
                        InfoRow(
                            "Tsükkel",
                            if (circulation.onMinutes != null && circulation.offMinutes != null) {
                                "${circulation.onMinutes} min / ${circulation.offMinutes} min"
                            } else "—"
                        )
                        InfoRow(
                            "Pump",
                            when {
                                circulation.zip == false -> "BLP, mitte ZIP"
                                circulation.zip == true -> "ZIP"
                                else -> "—"
                            },
                            valueColor = if (circulation.zip == false) SoojusWater else MaterialTheme.colorScheme.onSurface
                        )
                    } else {
                        Text(
                            "Tsirkulatsiooni seadeid ei õnnestunud lugeda.",
                            style = MaterialTheme.typography.bodyLarge,
                            color = SoojusMuted
                        )
                    }
                }
            }
        }

        Text(
            "Tarbevee pump: ${if (state.lux?.data?.outputs?.hotWaterPump == true) "töötab" else "seisab"} · " +
                "Kompressor: ${if (state.lux?.data?.outputs?.compressor == true) "töötab" else "seisab"} · " +
                "Allikas: ${if (state.lux?.primary == true) "pump otse" else "myUplink"}",
            style = MaterialTheme.typography.bodyMedium,
            color = SoojusMuted,
            modifier = Modifier.padding(bottom = 24.dp)
        )
    }
}
