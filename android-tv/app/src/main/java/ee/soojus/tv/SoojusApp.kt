package ee.soojus.tv

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Air
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.WaterDrop
import androidx.compose.material.icons.outlined.Waves
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.focus.focusRequester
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
import ee.soojus.tv.data.SettingsStore
import ee.soojus.tv.ui.alertBadgeCount
import ee.soojus.tv.ui.components.focusBorder
import ee.soojus.tv.ui.screens.AlarmsScreen
import ee.soojus.tv.ui.screens.ChristmasScreen
import ee.soojus.tv.ui.screens.EnergyScreen
import ee.soojus.tv.ui.screens.HomeScreen
import ee.soojus.tv.ui.screens.SettingsScreen
import ee.soojus.tv.ui.screens.VentilationScreen
import ee.soojus.tv.ui.screens.WaterScreen
import ee.soojus.tv.ui.screens.WeatherScreen
import ee.soojus.tv.ui.theme.SoojusBackground
import ee.soojus.tv.ui.theme.SoojusError
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusSurface
import ee.soojus.tv.ui.theme.SoojusTeal
import ee.soojus.tv.util.formatTimestamp
import kotlinx.coroutines.delay

enum class Screen(val label: String, val icon: ImageVector) {
    HOME("Kodu", Icons.Outlined.Home),
    WEATHER("Ilm", Icons.Outlined.WbSunny),
    WATER("Tarbevesi", Icons.Outlined.WaterDrop),
    VENTILATION("Ventilatsioon", Icons.Outlined.Air),
    ENERGY("Energia", Icons.Outlined.Bolt),
    ALARMS("Häired", Icons.Outlined.NotificationsActive),
    SETTINGS("Seaded", Icons.Outlined.Settings)
}

@Composable
fun SoojusApp(forceChristmas: Boolean = false, viewModel: SoojusViewModel = viewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var screenName by rememberSaveable {
        mutableStateOf(
            Screen.entries.firstOrNull { it.name == viewModel.savedScreen() }?.name
                ?: Screen.HOME.name
        )
    }
    val screen = Screen.valueOf(screenName)
    val context = LocalContext.current
    val initialNavFocus = remember { FocusRequester() }
    val ventRefreshFocus = remember { FocusRequester() }

    // --- Jõuluüllatus -------------------------------------------------------
    val settings = remember { SettingsStore(context) }
    var christmasMode by remember { mutableStateOf(settings.christmasMode) }
    var showChristmas by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        showChristmas = forceChristmas ||
            Christmas.shouldShow(settings.christmasMode, settings.christmasLastShown)
    }

    if (showChristmas) {
        ChristmasScreen(
            onDismiss = {
                settings.christmasLastShown = java.time.LocalDate.now().toString()
                showChristmas = false
            },
            onOpenGo3 = {
                val pkg = "tv.go3.android.tv"
                val intent = context.packageManager.getLaunchIntentForPackage(pkg)
                    ?: Intent().setClassName(
                        pkg,
                        "pl.atende.mobile.tv.ui.gui.main.activity.SplashActivity"
                    )
                runCatching {
                    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }.onFailure {
                    Toast.makeText(context, "Go3 rakendust ei leitud.", Toast.LENGTH_LONG).show()
                }
                Unit
            },
            musicEnabled = settings.christmasMusic,
            onMusicChange = { settings.christmasMusic = it }
        )
        return
    }

    LaunchedEffect(Unit) {
        delay(120)
        runCatching { initialNavFocus.requestFocus() }
    }

    val selectScreen: (Screen) -> Unit = { item ->
        screenName = item.name
        viewModel.saveScreen(item.name)
    }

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

    BackHandler(enabled = screen != Screen.HOME) { selectScreen(Screen.HOME) }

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
            onSelect = selectScreen,
            initialFocus = initialNavFocus,
            ventRefreshFocus = ventRefreshFocus
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxHeight()
                .padding(horizontal = 40.dp, vertical = 28.dp)
        ) {
            if (screen != Screen.WEATHER) {
                StaleDataBanner(state)
            }
            when (screen) {
                Screen.HOME -> HomeScreen(state, onRefresh = { viewModel.refresh(manual = true) })
                Screen.WEATHER -> WeatherScreen(
                    state = state,
                    onRefresh = { viewModel.refresh(manual = true) }
                )
                Screen.WATER -> WaterScreen(state)
                Screen.VENTILATION -> VentilationScreen(
                    state = state,
                    onSend = { viewModel.sendVentilation(it) },
                    onRefresh = { viewModel.refresh(manual = true) },
                    refreshFocus = ventRefreshFocus
                )
                Screen.ENERGY -> EnergyScreen(state)
                Screen.ALARMS -> AlarmsScreen(
                    state = state,
                    onRefresh = { viewModel.refresh(manual = true) }
                )
                Screen.SETTINGS -> SettingsScreen(
                    state = state,
                    onSaveUrl = { viewModel.updateServerUrl(it) },
                    onPriceChange = { viewModel.updatePrice(it) },
                    onRefreshChange = { viewModel.updateRefreshSeconds(it) },
                    onRefresh = { viewModel.refresh(manual = true) },
                    onSaveSnapshot = { viewModel.saveSnapshot() },
                    onOpenWeb = openWebSettings,
                    christmasMode = christmasMode,
                    onChristmasModeChange = {
                        christmasMode = it
                        settings.christmasMode = it
                    }
                )
            }
        }
    }
}

@Composable
private fun StaleDataBanner(state: SoojusState) {
    if (!state.staleData || state.lastUpdated == null) return
    val accent = Color(0xFFFFC65C)
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 10.dp),
        shape = RoundedCornerShape(12.dp),
        color = accent.copy(alpha = 0.12f),
        contentColor = accent
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.Outlined.CloudOff, contentDescription = null, tint = accent)
            Spacer(Modifier.width(12.dp))
            Text(
                buildString {
                    append("Andmed vanad · uuendatud ")
                    append(formatTimestamp(state.lastUpdated))
                    if (state.refreshing) append(" · uuendan…")
                    else append(" · proovin uuesti")
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.weight(1f)
            )
        }
    }
}

@Composable
private fun NavigationRail(
    state: SoojusState,
    selected: Screen,
    onSelect: (Screen) -> Unit,
    initialFocus: FocusRequester,
    ventRefreshFocus: FocusRequester
) {
    val hasData = state.lastUpdated != null
    val online = hasData && !state.staleData

    Column(
        modifier = Modifier
            .width(238.dp)
            .fillMaxHeight()
            .background(SoojusSurface.copy(alpha = 0.55f))
            .padding(horizontal = 18.dp, vertical = 24.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(
                Icons.Outlined.Waves,
                contentDescription = null,
                tint = SoojusTeal,
                modifier = Modifier.size(28.dp)
            )
            Spacer(Modifier.width(10.dp))
            Text(
                "soojus.",
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.Bold
            )
        }
        Spacer(Modifier.height(20.dp))
        Screen.entries.forEach { item ->
            NavButton(
                item = item,
                selected = item == selected,
                badge = if (item == Screen.ALARMS) state.alertBadgeCount() else 0,
                initialFocus = if (item == selected) initialFocus else null,
                // Vana erijuht Värskenda-nupule (ventRefreshFocus) eemaldatud: kui päis on
                // LazyColumn'ist välja kerinud, ei oleks FocusRequester enam seotud ja rakendus jookseb kokku.
                rightFocus = null,
                onClick = { onSelect(item) }
            )
            Spacer(Modifier.height(3.dp))
        }
        Spacer(Modifier.weight(1f))
        Text(
            when {
                online -> "Võrgus"
                hasData -> "Andmed vanad"
                else -> "Ühendus puudub"
            },
            style = MaterialTheme.typography.labelLarge,
            color = when {
                online -> SoojusTeal
                hasData -> Color(0xFFFFC65C)
                else -> MaterialTheme.colorScheme.error
            }
        )
        Spacer(Modifier.height(4.dp))
        Text(
            "Uuendatud ${formatTimestamp(state.lastUpdated)}",
            style = MaterialTheme.typography.bodyMedium,
            color = SoojusMuted
        )
        Spacer(Modifier.height(10.dp))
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
    badge: Int,
    initialFocus: FocusRequester?,
    rightFocus: FocusRequester?,
    onClick: () -> Unit
) {
    var focused by remember { mutableStateOf(false) }
    Button(
        onClick = onClick,
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .then(if (initialFocus != null) Modifier.focusRequester(initialFocus) else Modifier)
            .focusProperties { if (rightFocus != null) right = rightFocus }
            .onFocusChanged { focused = it.isFocused }
            .then(focusBorder(focused)),
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (selected) SoojusTeal.copy(alpha = 0.18f) else Color.Transparent,
            contentColor = if (selected) SoojusTeal else SoojusMuted
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Start
        ) {
            Icon(item.icon, contentDescription = null, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(12.dp))
            Text(item.label, style = MaterialTheme.typography.titleMedium)
            if (badge > 0) {
                Spacer(Modifier.weight(1f))
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(SoojusError),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        if (badge > 9) "9+" else badge.toString(),
                        style = MaterialTheme.typography.labelMedium,
                        color = SoojusBackground,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }
}
