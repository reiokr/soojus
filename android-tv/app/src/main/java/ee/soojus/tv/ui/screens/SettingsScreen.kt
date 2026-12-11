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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import ee.soojus.tv.BuildConfig
import ee.soojus.tv.SoojusState
import ee.soojus.tv.ui.components.ChoiceButton
import ee.soojus.tv.ui.components.InfoRow
import ee.soojus.tv.ui.components.PrimaryButton
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.components.SecondaryButton
import ee.soojus.tv.ui.connected
import ee.soojus.tv.ui.dataSource
import ee.soojus.tv.ui.theme.SoojusMuted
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
    onOpenWeb: () -> Unit
) {
    var url by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }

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
                        label = { Text("Serveri URL") },
                        textStyle = MaterialTheme.typography.bodyLarge,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri)
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        PrimaryButton("Salvesta URL", onClick = { onSaveUrl(url.trim()) })
                        SecondaryButton("Kontrolli ühendust", onClick = onRefresh, icon = Icons.Outlined.Refresh)
                        SecondaryButton("Ava veebiseaded", onClick = onOpenWeb, icon = Icons.AutoMirrored.Outlined.OpenInNew)
                    }
                    Spacer(Modifier.height(14.dp))
                    InfoRow("Ühendus", if (state.connected()) "Võrgus" else "Puudub")
                    InfoRow("Andmeallikas", state.dataSource())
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
                                modifier = Modifier.weight(1f).focusProperties { down = FocusRequester.Cancel }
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
