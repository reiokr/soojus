package ee.soojus.tv.ui.screens

import androidx.compose.ui.focus.focusProperties
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.SaveAlt
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ee.soojus.tv.BuildConfig
import ee.soojus.tv.SoojusState
import ee.soojus.tv.ui.components.ChoiceButton
import ee.soojus.tv.ui.components.ErrorBanner
import ee.soojus.tv.ui.components.InfoRow
import ee.soojus.tv.ui.components.PrimaryButton
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.components.SecondaryButton
import ee.soojus.tv.ui.connected
import ee.soojus.tv.ui.dataSource
import ee.soojus.tv.ui.theme.SoojusError
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusOk
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.util.formatPrice
import ee.soojus.tv.util.formatTimestamp

@Composable
fun SettingsScreen(
    state: SoojusState,
    onSaveUrl: (String) -> Unit,
    onPriceChange: (Double) -> Unit,
    onRefreshChange: (Int) -> Unit,
    onRefresh: () -> Unit,
    onSaveSnapshot: () -> Unit,
    onOpenWeb: () -> Unit,
    christmasMode: String = ee.soojus.tv.Christmas.AUTO,
    onChristmasModeChange: (String) -> Unit = {}
) {
    var url by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
    val trimmedUrl = url.trim()
    val urlValid = trimmedUrl.startsWith("http://") || trimmedUrl.startsWith("https://")

    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        contentPadding = PaddingValues(end = 8.dp, bottom = 24.dp)
    ) {
        item {
            ScreenHeader(
                title = "Seaded",
                subtitle = "Ühendus ja TV-rakenduse väikesed eelistused"
            )
        }

        if (state.error != null) {
            item { ErrorBanner(state.error, onRetry = onRefresh) }
        }

        item {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface
            ) {
                Column(modifier = Modifier.padding(24.dp)) {
                    Text("SERVER", style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it },
                        modifier = Modifier.fillMaxWidth(0.82f).focusProperties { up = FocusRequester.Cancel },
                        singleLine = true,
                        isError = !urlValid,
                        label = { Text("Serveri URL") },
                        textStyle = MaterialTheme.typography.bodyLarge,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri)
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        PrimaryButton(
                            "Salvesta URL",
                            onClick = { onSaveUrl(trimmedUrl) },
                            enabled = urlValid
                        )
                        SecondaryButton(
                            text = if (state.refreshing) "Kontrollin…" else "Kontrolli ühendust",
                            onClick = onRefresh,
                            enabled = !state.refreshing,
                            icon = Icons.Outlined.Refresh
                        )
                        SecondaryButton("Ava veebiseaded", onClick = onOpenWeb, icon = Icons.AutoMirrored.Outlined.OpenInNew)
                    }
                    if (!urlValid) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "URL peab algama aadressiga http:// või https://",
                            style = MaterialTheme.typography.bodyMedium,
                            color = SoojusError
                        )
                    }
                    Spacer(Modifier.height(14.dp))
                    InfoRow("Ühendus", if (state.connected()) "Võrgus" else "Puudub")
                    InfoRow("Andmeallikas", state.dataSource())
                    InfoRow(
                        "Andmete seis",
                        when {
                            state.staleData -> "Vananenud"
                            state.lastUpdated != null -> "Värske"
                            else -> "Puudub"
                        },
                        valueColor = if (state.staleData) Color(0xFFFFC65C)
                        else MaterialTheme.colorScheme.onSurface
                    )
                    InfoRow("Viimati uuendatud", formatTimestamp(state.lastUpdated))
                    InfoRow("TV rakenduse versioon", BuildConfig.VERSION_NAME)
                    InfoRow("Serveri versioon", state.status?.appVersion ?: "—")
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
                    Text("ANDMETE HETKTÕMMIS", style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Salvestab kõigi ekraanide praegused väärtused (temperatuurid, ventilatsioon, " +
                            "energia, ilm) JSON-faili. Faili saab arvutisse kopeerida ADB-ga.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(12.dp))
                    PrimaryButton(
                        text = if (state.snapshotBusy) "Salvestan…" else "Salvesta hetktõmmis",
                        onClick = onSaveSnapshot,
                        icon = Icons.Outlined.SaveAlt
                    )
                    if (state.snapshotFile != null) {
                        Spacer(Modifier.height(10.dp))
                        Text(
                            "Salvestatud: ${state.snapshotFile.substringAfterLast('/')}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = SoojusOk
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            state.snapshotFile,
                            style = MaterialTheme.typography.labelMedium,
                            color = SoojusMuted,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (state.snapshotError != null) {
                        Spacer(Modifier.height(10.dp))
                        Text(
                            state.snapshotError,
                            style = MaterialTheme.typography.bodyMedium,
                            color = SoojusError
                        )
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
                    Text("KUUPROGNOOSI HIND", style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Lihtne hinnanguline elektrihind TV kuluprognoosi jaoks. Täpne tariif jääb veebirakendusse.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        SecondaryButton("− 0,01", onClick = { onPriceChange(state.price - 0.01) })
                        Text(
                            formatPrice(state.price),
                            style = MaterialTheme.typography.headlineMedium,
                            color = SoojusTeal
                        )
                        SecondaryButton("+ 0,01", onClick = { onPriceChange(state.price + 0.01) })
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
                    Text("VÄRSKENDUS", style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        for (seconds in listOf(30, 60, 300)) {
                            ChoiceButton(
                                text = when (seconds) {
                                    30 -> "30 s"
                                    60 -> "1 min"
                                    else -> "5 min"
                                },
                                selected = state.refreshSeconds == seconds,
                                onClick = { onRefreshChange(seconds) },
                                modifier = Modifier.weight(1f)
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
                    Text("JÕULUD", style = MaterialTheme.typography.labelMedium, color = SoojusMuted)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Jõuluvaade (kuusk, lumi ja muusika) avaneb rakenduse avamisel 23.–26.12 kord päevas. " +
                            "Siit saad selle alati sisse või välja lülitada.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        for (mode in ee.soojus.tv.Christmas.modes) {
                            ChoiceButton(
                                text = when (mode) {
                                    ee.soojus.tv.Christmas.AUTO -> "Automaatne"
                                    ee.soojus.tv.Christmas.ON -> "Sees"
                                    else -> "Väljas"
                                },
                                selected = christmasMode == mode,
                                onClick = { onChristmasModeChange(mode) },
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }
        }

        item {
            Text(
                "Tariif ja arve, teavitused, varukoopia, Luxtronik, myUplink ning ventilatsiooni täpsemad sätted " +
                    "jäävad olemasolevasse veebirakendusse. „Ava veebiseaded“ avab selle TV brauseris.",
                style = MaterialTheme.typography.bodyMedium,
                color = SoojusMuted,
                modifier = Modifier.padding(top = 4.dp)
            )
        }
    }
}
