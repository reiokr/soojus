package ee.soojus.tv.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.focus.focusProperties
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Autorenew
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.North
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.unit.dp
import ee.soojus.tv.SoojusState
import ee.soojus.tv.data.VentControlRequest
import ee.soojus.tv.ui.components.ChoiceButton
import ee.soojus.tv.ui.components.ErrorBanner
import ee.soojus.tv.ui.components.LoadingBlock
import ee.soojus.tv.ui.components.MetricCard
import ee.soojus.tv.ui.components.ModeButton
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import ee.soojus.tv.util.formatValue

@Composable
fun VentilationScreen(
    state: SoojusState,
    onSend: (VentControlRequest) -> Unit
) {
    val view = state.airobot
    val data = view?.data
    val currentMode = view?.mode
    val busy = state.ventBusy

    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        contentPadding = PaddingValues(end = 8.dp, bottom = 24.dp)
    ) {
        item {
            ScreenHeader(
                title = "Ventilatsioon",
                subtitle = if (view?.configured == true) {
                    "Praegu: ${view.modeText ?: currentMode ?: "—"} · kiirus ${data?.fans?.supplyLevel ?: "—"}/10"
                } else "Ventilatsiooniseade olek"
            )
        }

        if (state.ventError != null) {
            item { ErrorBanner(state.ventError) }
        }

        if (state.loading && view == null) {
            item { LoadingBlock("Laadin ventilatsiooni andmeid…") }
            return@LazyColumn
        }

        if (view?.configured != true) {
            item {
                ErrorBanner("Ventilatsiooniseade pole serveris seadistatud. Ava veebiseaded ja ühenda Airobot.")
            }
            return@LazyColumn
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                MetricCard(
                    label = "CO₂",
                    value = formatValue(data?.co2, "ppm"),
                    hint = "Siseõhu kvaliteet",
                    accent = SoojusTeal,
                    modifier = Modifier.weight(1f)
                )
                MetricCard(
                    label = "Sissepuhke õhk",
                    value = formatValue(data?.temperatures?.supply, "°C", 1),
                    hint = "Väljatõmme ${formatValue(data?.temperatures?.extract, "°C", 1)}",
                    accent = SoojusWater,
                    modifier = Modifier.weight(1f)
                )
                MetricCard(
                    label = "Ventilaator",
                    value = "${data?.fans?.supplyLevel ?: "—"} / 10",
                    hint = if (data?.switches?.filterAlert == true) "Filter vajab vahetust" else "Filter korras",
                    accent = if (data?.switches?.filterAlert == true) SoojusWater else SoojusTeal,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        item {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface
            ) {
                Column(modifier = Modifier.padding(24.dp)) {
                    Text("REŽIIM", style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
                    Spacer(Modifier.height(12.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            ModeButton(
                                title = "Automaatne",
                                hint = "CO₂ järgi",
                                icon = Icons.Outlined.Autorenew,
                                selected = currentMode == "auto",
                                current = currentMode == "auto",
                                enabled = !busy,
                                onClick = { onSend(VentControlRequest(mode = "auto")) },
                                modifier = Modifier.weight(1f).focusProperties { up = FocusRequester.Cancel }
                            )
                            ModeButton(
                                title = "Manuaalne",
                                hint = "Vali kiirus",
                                icon = Icons.Outlined.Tune,
                                selected = currentMode == "manual",
                                current = currentMode == "manual",
                                enabled = !busy,
                                onClick = {
                                    onSend(
                                        VentControlRequest(
                                            mode = "manual",
                                            fanLevel = data?.settings?.manualFanLevel ?: 5
                                        )
                                    )
                                },
                                modifier = Modifier.weight(1f).focusProperties { up = FocusRequester.Cancel }
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            ModeButton(
                                title = "Õhutus",
                                hint = "Ajutine võimendus",
                                icon = Icons.Outlined.Bolt,
                                selected = currentMode == "boost",
                                current = currentMode == "boost",
                                enabled = !busy,
                                onClick = { onSend(VentControlRequest(mode = "boost", minutes = 20)) },
                                modifier = Modifier.weight(1f).focusProperties { up = FocusRequester.Cancel }
                            )
                            ModeButton(
                                title = "Ülerõhk",
                                hint = "Ajutine ülerõhk",
                                icon = Icons.Outlined.North,
                                selected = currentMode == "overpressure",
                                current = currentMode == "overpressure",
                                enabled = !busy,
                                onClick = { onSend(VentControlRequest(mode = "overpressure", minutes = 20)) },
                                modifier = Modifier.weight(1f).focusProperties { up = FocusRequester.Cancel }
                            )
                        }
                    }
                }
            }
        }

        item {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface
            ) {
                Column(modifier = Modifier.padding(24.dp)) {
                    Text("MANUAALNE KIIRUS", style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Vali kiirus 1–10. Klõps rakendab manuaalrežiimi kohe.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(12.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (level in 1..5) {
                                ChoiceButton(
                                    text = level.toString(),
                                    selected = currentMode == "manual" && data?.settings?.manualFanLevel == level,
                                    enabled = !busy,
                                    onClick = { onSend(VentControlRequest(mode = "manual", fanLevel = level)) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (level in 6..10) {
                                ChoiceButton(
                                    text = level.toString(),
                                    selected = currentMode == "manual" && data?.settings?.manualFanLevel == level,
                                    enabled = !busy,
                                    onClick = { onSend(VentControlRequest(mode = "manual", fanLevel = level)) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            DurationRow(
                title = "ÕHUTUSE KESTUS (MIN)",
                hint = "Õhutus lülitub valitud aja möödudes ise välja.",
                currentMinutes = data?.settings?.boostTimeout?.div(60),
                busy = busy,
                onPick = { minutes -> onSend(VentControlRequest(mode = "boost", minutes = minutes)) }
            )
        }

        item {
            DurationRow(
                title = "ÜLERÕHU KESTUS (MIN)",
                hint = "Ülerõhk lülitub valitud aja möödudes ise välja.",
                currentMinutes = data?.settings?.overpressureTimeout?.div(60),
                busy = busy,
                last = true,
                onPick = { minutes -> onSend(VentControlRequest(mode = "overpressure", minutes = minutes)) }
            )
        }

        item {
            Text(
                "Täpsemad ventilatsiooniseaded (power, bypass, niiskus, VOC, PM2,5, filter) on veebirakenduses.",
                style = MaterialTheme.typography.bodyMedium,
                color = SoojusMuted,
                modifier = Modifier.padding(top = 4.dp)
            )
        }
    }
}

@Composable
private fun DurationRow(
    title: String,
    hint: String,
    currentMinutes: Int?,
    busy: Boolean,
    last: Boolean = false,
    onPick: (Int) -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Column(modifier = Modifier.padding(24.dp)) {
            Text(title, style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
            Spacer(Modifier.height(8.dp))
            Text(hint, style = MaterialTheme.typography.bodyMedium, color = SoojusMuted)
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (minutes in listOf(5, 10, 15, 20, 30, 45, 60)) {
                    ChoiceButton(
                        text = minutes.toString(),
                        selected = currentMinutes == minutes,
                        enabled = !busy,
                        onClick = { onPick(minutes) },
                        modifier = if (last) {
                            Modifier.weight(1f).focusProperties { down = FocusRequester.Cancel }
                        } else Modifier.weight(1f)
                    )
                }
            }
        }
    }
}
