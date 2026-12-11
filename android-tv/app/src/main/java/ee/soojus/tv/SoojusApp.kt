package ee.soojus.tv

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Air
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.WaterDrop
import androidx.compose.material.icons.outlined.Waves
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import ee.soojus.tv.ui.components.focusBorder
import ee.soojus.tv.ui.screens.EnergyScreen
import ee.soojus.tv.ui.screens.HomeScreen
import ee.soojus.tv.ui.screens.SettingsScreen
import ee.soojus.tv.ui.screens.VentilationScreen
import ee.soojus.tv.ui.screens.WaterScreen
import ee.soojus.tv.ui.theme.SoojusBackground
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusSurface
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.util.formatTimestamp

enum class Screen(val label: String, val icon: ImageVector) {
    HOME("Kodu", Icons.Outlined.Home),
    WATER("Tarbevesi", Icons.Outlined.WaterDrop),
    VENTILATION("Ventilatsioon", Icons.Outlined.Air),
    ENERGY("Energia", Icons.Outlined.Bolt),
    SETTINGS("Seaded", Icons.Outlined.Settings)
}

@Composable
fun SoojusApp(viewModel: SoojusViewModel = viewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var screenName by rememberSaveable { mutableStateOf(Screen.HOME.name) }
    val screen = Screen.valueOf(screenName)
    val context = LocalContext.current

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> viewModel.startPolling()
                Lifecycle.Event.ON_STOP -> viewModel.stopPolling()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    BackHandler(enabled = screen != Screen.HOME) { screenName = Screen.HOME.name }

    val openWebSettings: () -> Unit = {
        runCatching {
            val url = state.serverUrl.trimEnd('/') + "/?ui=next&page=settings"
            context.startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse(url))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }.onFailure {
            Toast.makeText(context, "Veebibrauserit ei leitud.", Toast.LENGTH_LONG).show()
        }
        Unit
    }

    Row(
        modifier = Modifier
            .fillMaxSize()
            .background(SoojusBackground)
    ) {
        NavigationRail(
            state = state,
            selected = screen,
            onSelect = { screenName = it.name }
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight()
                .padding(horizontal = 40.dp, vertical = 28.dp)
        ) {
            when (screen) {
                Screen.HOME -> HomeScreen(state, onRefresh = { viewModel.refresh(manual = true) })
                Screen.WATER -> WaterScreen(state)
                Screen.VENTILATION -> VentilationScreen(
                    state = state,
                    onSend = { viewModel.sendVentilation(it) }
                )
                Screen.ENERGY -> EnergyScreen(state)
                Screen.SETTINGS -> SettingsScreen(
                    state = state,
                    onSaveUrl = { viewModel.updateServerUrl(it) },
                    onPriceChange = { viewModel.updatePrice(it) },
                    onRefreshChange = { viewModel.updateRefreshSeconds(it) },
                    onRefresh = { viewModel.refresh(manual = true) },
                    onOpenWeb = openWebSettings
                )
            }
        }
    }
}

@Composable
private fun NavigationRail(
    state: SoojusState,
    selected: Screen,
    onSelect: (Screen) -> Unit
) {
    Column(
        modifier = Modifier
            .width(238.dp)
            .fillMaxHeight()
            .background(SoojusSurface.copy(alpha = 0.55f))
            .padding(horizontal = 18.dp, vertical = 26.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Waves, contentDescription = null, tint = SoojusTeal, modifier = Modifier.size(28.dp))
            Spacer(Modifier.width(10.dp))
            Text(
                "soojus.",
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.Bold
            )
        }
        Spacer(Modifier.height(26.dp))
        Screen.entries.forEach { item ->
            NavButton(item = item, selected = item == selected, onClick = { onSelect(item) })
            Spacer(Modifier.height(6.dp))
        }
        Spacer(Modifier.weight(1f))
        Text(
            if (state.points.isNotEmpty() || state.lux?.data != null) "Võrgus" else "Ühendus puudub",
            style = MaterialTheme.typography.labelLarge,
            color = if (state.points.isNotEmpty() || state.lux?.data != null) SoojusTeal else MaterialTheme.colorScheme.error
        )
        Spacer(Modifier.height(4.dp))
        Text(
            "Uuendatud ${formatTimestamp(state.lastUpdated)}",
            style = MaterialTheme.typography.bodyMedium,
            color = SoojusMuted
        )
        Spacer(Modifier.height(18.dp))
        Text(
            "TV · ${state.device?.product?.name ?: "Soojus"}",
            style = MaterialTheme.typography.labelMedium,
            color = SoojusMuted
        )
    }
}

@Composable
private fun NavButton(
    item: Screen,
    selected: Boolean,
    onClick: () -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    Button(
        onClick = onClick,
        modifier = Modifier
            .fillMaxWidth()
            .height(62.dp)
            .onFocusChanged { focused = it.isFocused }
            .then(focusBorder(focused, selected)),
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (selected) SoojusTeal.copy(alpha = 0.18f) else Color.Transparent,
            contentColor = if (selected) SoojusTeal else SoojusMuted
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Start
        ) {
            Icon(item.icon, contentDescription = null, modifier = Modifier.size(24.dp))
            Spacer(Modifier.width(12.dp))
            Text(item.label, style = MaterialTheme.typography.titleMedium)
        }
    }
}
