package ee.soojus.tv.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import ee.soojus.tv.SoojusState
import ee.soojus.tv.ui.AlertRow
import ee.soojus.tv.ui.AlertSeverity
import ee.soojus.tv.ui.alertRows
import ee.soojus.tv.ui.components.LoadingBlock
import ee.soojus.tv.ui.components.ScreenHeader
import ee.soojus.tv.ui.components.SecondaryButton
import ee.soojus.tv.ui.components.focusBorder
import ee.soojus.tv.ui.theme.SoojusError
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusOk
import ee.soojus.tv.ui.theme.SoojusTeal

@Composable
fun AlarmsScreen(state: SoojusState, onRefresh: () -> Unit) {
    val rows = state.alertRows()

    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(end = 8.dp, bottom = 24.dp)
    ) {
        item {
            ScreenHeader(
                title = "Häired",
                subtitle = "Aktiivsed teavitused ja viimased seadmevead",
                action = {
                    SecondaryButton(
                        text = if (state.refreshing) "Kontrollin…" else "Värskenda",
                        onClick = onRefresh,
                        enabled = !state.refreshing,
                        icon = Icons.Outlined.Refresh,
                        modifier = Modifier.focusProperties {
                            up = FocusRequester.Cancel
                            if (rows.isEmpty()) down = FocusRequester.Cancel
                        }
                    )
                }
            )
        }

        if (state.loading && state.lastUpdated == null) {
            item { LoadingBlock("Laadin häirete olekut…") }
            return@LazyColumn
        }

        if (rows.isEmpty()) {
            item { AllClearCard() }
        } else {
            itemsIndexed(rows) { index, row ->
                AlertCard(row = row, first = index == 0, last = index == rows.lastIndex)
            }
        }

        item {
            Text(
                "Häirete lähtestamine ja kogu ajalugu on myUplinkis või veebirakenduses. " +
                    "Siin kuvatakse ainult aktiivseid teavitusi ja viimaseid seadmevigu.",
                style = MaterialTheme.typography.bodyMedium,
                color = SoojusMuted,
                modifier = Modifier.padding(top = 6.dp)
            )
        }
    }
}

@Composable
private fun AllClearCard() {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = SoojusOk.copy(alpha = 0.12f)
    ) {
        Row(
            modifier = Modifier.padding(24.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                Icons.Outlined.VerifiedUser,
                contentDescription = null,
                tint = SoojusOk,
                modifier = Modifier.size(40.dp)
            )
            Spacer(Modifier.width(18.dp))
            Column {
                Text(
                    "Kõik korras",
                    style = MaterialTheme.typography.headlineMedium,
                    color = SoojusOk
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    "Aktiivseid häireid ega ventilatsiooni vigu ei ole.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = SoojusMuted
                )
            }
        }
    }
}

@Composable
private fun AlertCard(row: AlertRow, first: Boolean, last: Boolean) {
    var focused by remember { mutableStateOf(false) }
    val accent = when (row.severity) {
        AlertSeverity.ERROR -> SoojusError
        AlertSeverity.WARNING -> Color(0xFFFFC65C)
        AlertSeverity.INFO -> SoojusTeal
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .focusProperties {
                if (first) up = FocusRequester.Cancel
                if (last) down = FocusRequester.Cancel
            }
            .onFocusChanged { focused = it.isFocused }
            .then(focusBorder(focused))
            .focusable(),
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Row(
            modifier = Modifier.padding(18.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(accent.copy(alpha = 0.16f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    if (row.severity == AlertSeverity.ERROR) Icons.Outlined.ErrorOutline
                    else Icons.Outlined.WarningAmber,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(25.dp)
                )
            }
            Spacer(Modifier.width(16.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    row.title,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface
                )
                if (!row.description.isNullOrBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        row.description,
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted
                    )
                }
                if (!row.meta.isNullOrBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        row.meta,
                        style = MaterialTheme.typography.labelMedium,
                        color = SoojusMuted
                    )
                }
            }
        }
    }
}
