package ee.soojus.tv.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Air
import androidx.compose.material.icons.outlined.Autorenew
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.North
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import ee.soojus.tv.SoojusState
import ee.soojus.tv.data.VentControlRequest
import ee.soojus.tv.ui.components.ChoiceButton
import ee.soojus.tv.ui.components.ErrorBanner
import ee.soojus.tv.ui.components.LoadingBlock
import ee.soojus.tv.ui.components.MetricCard
import ee.soojus.tv.ui.components.ModeButton
import ee.soojus.tv.ui.components.PrimaryButton
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.components.SecondaryButton
import ee.soojus.tv.ui.theme.SoojusError
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusOk
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.ui.theme.SoojusWater
import ee.soojus.tv.util.formatValue
import kotlinx.coroutines.delay

private data class PendingVent(
    val request: VentControlRequest,
    val title: String,
    val detail: String
)

private fun pendingFor(request: VentControlRequest): PendingVent {
    val title = when (request.mode) {
        "auto" -> "Lülita ventilatsioon automaatrežiimile?"
        "manual" -> "Lülita manuaalsele kiirusele ${request.fanLevel ?: "—"}?"
        "boost" -> "Lülita õhutus ${request.minutes ?: 20} minutiks?"
        "overpressure" -> "Lülita ülerõhk ${request.minutes ?: 20} minutiks?"
        else -> "Rakenda ventilatsiooni käsk?"
    }
    val detail = when (request.mode) {
        "auto" -> "Seade hakkab automaatselt CO₂ ja niiskuse järgi kiirust valima."
        "manual" -> "Seade lülitub manuaalrežiimi ja hoiab valitud kiirust seni, kuni seda muudad."
        "boost" -> "Õhutus lülitub valitud aja möödudes automaatselt välja."
        "overpressure" -> "Ülerõhk lülitub valitud aja möödudes automaatselt välja."
        else -> "Muudatus rakendub kohe."
    }
    return PendingVent(request, title, detail)
}

@Composable
fun VentilationScreen(
    state: SoojusState,
    onSend: (VentControlRequest) -> Unit,
    onRefresh: () -> Unit,
    refreshFocus: FocusRequester
) {
    val view = state.airobot
    val data = view?.data
    val currentMode = view?.mode
    val busy = state.ventBusy
    var pending by remember { mutableStateOf<PendingVent?>(null) }
    // Fookuse ankrud režiiminuppude kahele reale, et üles-liikumine ei katkeks.
    val modeAutoFocus = remember { FocusRequester() }
    val modeManualFocus = remember { FocusRequester() }

    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            contentPadding = PaddingValues(end = 8.dp, bottom = 24.dp)
        ) {
            item {
                ScreenHeader(
                    title = "Ventilatsioon",
                    subtitle = if (view?.configured == true) {
                        "Kinnitusega · praegu: ${view.modeText ?: currentMode ?: "—"} · " +
                            "kiirus ${data?.fans?.supplyLevel ?: "—"}/10"
                    } else "Ventilatsiooniseade olek",
                    action = {
                        SecondaryButton(
                            text = if (state.refreshing) "Uuendan…" else "Värskenda",
                            onClick = onRefresh,
                            enabled = !state.refreshing,
                            icon = Icons.Outlined.Refresh,
                            modifier = Modifier
                                .focusRequester(refreshFocus)
                                .focusProperties { up = FocusRequester.Cancel }
                        )
                    }
                )
            }

            if (state.loading && view == null) {
                item { LoadingBlock("Laadin ventilatsiooni andmeid…") }
                return@LazyColumn
            }

            if (view == null) {
                item {
                    ErrorBanner(
                        state.error ?: "Ventilatsiooni andmeid ei õnnestunud laadida.",
                        onRetry = onRefresh
                    )
                }
                return@LazyColumn
            }

            if (view.configured != true) {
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
                                    onClick = { if (!busy) pending = pendingFor(VentControlRequest(mode = "auto")) },
                                    modifier = Modifier.weight(1f)
                                        .focusRequester(modeAutoFocus)
                                        .focusProperties { up = refreshFocus }
                                )
                                ModeButton(
                                    title = "Manuaalne",
                                    hint = "Vali kiirus",
                                    icon = Icons.Outlined.Tune,
                                    selected = currentMode == "manual",
                                    current = currentMode == "manual",
                                    onClick = {
                                        if (!busy) {
                                            pending = pendingFor(
                                                VentControlRequest(
                                                    mode = "manual",
                                                    fanLevel = data?.settings?.manualFanLevel ?: 5
                                                )
                                            )
                                        }
                                    },
                                    modifier = Modifier.weight(1f)
                                        .focusRequester(modeManualFocus)
                                        .focusProperties { up = refreshFocus }
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                ModeButton(
                                    title = "Õhutus",
                                    hint = "Ajutine võimendus",
                                    icon = Icons.Outlined.Bolt,
                                    selected = currentMode == "boost",
                                    current = currentMode == "boost",
                                    onClick = {
                                        if (!busy) {
                                            pending = pendingFor(
                                                VentControlRequest(mode = "boost", minutes = 20)
                                            )
                                        }
                                    },
                                    modifier = Modifier.weight(1f).focusProperties { up = modeAutoFocus }
                                )
                                ModeButton(
                                    title = "Ülerõhk",
                                    hint = "Ajutine ülerõhk",
                                    icon = Icons.Outlined.North,
                                    selected = currentMode == "overpressure",
                                    current = currentMode == "overpressure",
                                    onClick = {
                                        if (!busy) {
                                            pending = pendingFor(
                                                VentControlRequest(mode = "overpressure", minutes = 20)
                                            )
                                        }
                                    },
                                    modifier = Modifier.weight(1f).focusProperties { up = modeManualFocus }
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
                            "Vali kiirus 1–10. Muudatus küsib kinnitust.",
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
                                            onClick = {
                                            if (!busy) {
                                                pending = pendingFor(
                                                    VentControlRequest(mode = "manual", fanLevel = level)
                                                )
                                            }
                                        },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                for (level in 6..10) {
                                    ChoiceButton(
                                        text = level.toString(),
                                        selected = currentMode == "manual" && data?.settings?.manualFanLevel == level,
                                            onClick = {
                                            if (!busy) {
                                                pending = pendingFor(
                                                    VentControlRequest(mode = "manual", fanLevel = level)
                                                )
                                            }
                                        },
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
                    onPick = { minutes ->
                        pending = pendingFor(VentControlRequest(mode = "boost", minutes = minutes))
                    }
                )
            }

            item {
                DurationRow(
                    title = "ÜLERÕHU KESTUS (MIN)",
                    hint = "Ülerõhk lülitub valitud aja möödudes ise välja.",
                    currentMinutes = data?.settings?.overpressureTimeout?.div(60),
                    busy = busy,
                    last = true,
                    onPick = { minutes ->
                        pending = pendingFor(
                            VentControlRequest(mode = "overpressure", minutes = minutes)
                        )
                    }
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
        val overlayText = when {
            busy -> "Rakendan ventilatsiooni käsku…"
            state.ventError != null -> state.ventError
            state.ventNotice != null -> state.ventNotice
            else -> null
        }
        if (overlayText != null) {
            VentStatusOverlay(
                text = overlayText,
                color = when {
                    state.ventError != null -> SoojusError
                    busy -> SoojusTeal
                    else -> SoojusOk
                },
                busy = busy,
                isError = state.ventError != null && !busy,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 2.dp)
            )
        }
    }


    pending?.let { item ->
        ConfirmVentDialog(
            pending = item,
            busy = busy,
            onConfirm = {
                onSend(item.request)
                pending = null
            },
            onDismiss = { pending = null }
        )
    }
}

@Composable
private fun VentStatusOverlay(
    text: String,
    color: Color,
    busy: Boolean,
    isError: Boolean,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(99.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 8.dp,
        shadowElevation = 8.dp
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 22.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (busy) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    strokeWidth = 2.5.dp,
                    color = color
                )
            } else {
                Icon(
                    if (isError) Icons.Outlined.ErrorOutline else Icons.Outlined.CheckCircle,
                    contentDescription = null,
                    tint = color,
                    modifier = Modifier.size(22.dp)
                )
            }
            Spacer(Modifier.width(10.dp))
            Text(
                text,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 2
            )
        }
    }
}

@Composable
private fun ConfirmVentDialog(
    pending: PendingVent,
    busy: Boolean,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit
) {
    val cancelFocus = remember { FocusRequester() }
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier.width(560.dp),
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surface,
            tonalElevation = 8.dp
        ) {
            Column(modifier = Modifier.padding(30.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        Icons.Outlined.Air,
                        contentDescription = null,
                        tint = SoojusTeal,
                        modifier = Modifier.size(32.dp)
                    )
                    Spacer(Modifier.width(12.dp))
                    Text(
                        "Kinnita muudatus",
                        style = MaterialTheme.typography.headlineMedium
                    )
                }
                Spacer(Modifier.height(16.dp))
                Text(
                    pending.title,
                    style = MaterialTheme.typography.titleLarge
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    pending.detail,
                    style = MaterialTheme.typography.bodyLarge,
                    color = SoojusMuted
                )
                Spacer(Modifier.height(26.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    SecondaryButton(
                        text = "Tühista",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f).focusRequester(cancelFocus)
                    )
                    PrimaryButton(
                        text = "Kinnita",
                        onClick = onConfirm,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
    LaunchedEffect(Unit) {
        delay(80)
        runCatching { cancelFocus.requestFocus() }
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
                        onClick = { if (!busy) onPick(minutes) },
                        modifier = if (last) {
                            Modifier.weight(1f).focusProperties { down = FocusRequester.Cancel }
                        } else Modifier.weight(1f)
                    )
                }
            }
        }
    }
}
