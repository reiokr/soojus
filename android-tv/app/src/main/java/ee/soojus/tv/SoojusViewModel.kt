package ee.soojus.tv

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import ee.soojus.tv.data.AirobotViewDto
import ee.soojus.tv.data.ApiClient
import ee.soojus.tv.data.ApiException
import ee.soojus.tv.data.CacheStore
import ee.soojus.tv.data.CachedState
import ee.soojus.tv.data.CirculationDto
import ee.soojus.tv.data.DeviceDto
import ee.soojus.tv.data.EnergyReportDto
import ee.soojus.tv.data.LuxViewDto
import ee.soojus.tv.data.NotificationsDto
import ee.soojus.tv.data.PointDto
import ee.soojus.tv.data.SettingsStore
import ee.soojus.tv.data.SnapshotSettingsDto
import ee.soojus.tv.data.SnapshotStore
import ee.soojus.tv.data.StateSnapshot
import ee.soojus.tv.data.StatusDto
import ee.soojus.tv.data.SystemDto
import ee.soojus.tv.data.VentControlRequest
import ee.soojus.tv.data.WeatherViewDto
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlin.math.round

data class SoojusState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val status: StatusDto? = null,
    val system: SystemDto? = null,
    val device: DeviceDto? = null,
    val points: List<PointDto> = emptyList(),
    val airobot: AirobotViewDto? = null,
    val weather: WeatherViewDto? = null,
    val energy: EnergyReportDto? = null,
    val lux: LuxViewDto? = null,
    val circulation: CirculationDto? = null,
    val notifications: List<JsonObject> = emptyList(),
    val lastUpdated: Long? = null,
    /** Näitame ketilt taastatud või viimase ebaõnnestunud uuenduse järgset seisu. */
    val staleData: Boolean = false,
    val error: String? = null,
    val ventBusy: Boolean = false,
    val ventError: String? = null,
    val ventNotice: String? = null,
    val snapshotBusy: Boolean = false,
    val snapshotFile: String? = null,
    val snapshotError: String? = null,
    val serverUrl: String = "",
    val price: Double = SettingsStore.DEFAULT_PRICE,
    val refreshSeconds: Int = SettingsStore.DEFAULT_REFRESH_SECONDS
)

class SoojusViewModel(application: Application) : AndroidViewModel(application) {
    private val settings = SettingsStore(application)
    private val api = ApiClient(settings)
    private val cache = CacheStore(application)
    private val snapshots = SnapshotStore(application)

    private val _state = MutableStateFlow(
        SoojusState(
            serverUrl = settings.serverUrl,
            price = settings.price,
            refreshSeconds = settings.refreshSeconds
        )
    )
    val state: StateFlow<SoojusState> = _state.asStateFlow()

    private var pollJob: Job? = null
    private var refreshJob: Job? = null
    private var noticeJob: Job? = null
    private var lastFullAt = 0L
    private var lastWeatherAt = 0L
    private var deviceId: String? = null
    private var systemId: String? = null

    init {
        viewModelScope.launch {
            val cached = withContext(Dispatchers.IO) { cache.load() }
            if (cached != null && cached.lastUpdated != null && _state.value.lastUpdated == null) {
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = true,
                        status = cached.status,
                        system = cached.system,
                        device = cached.device,
                        points = cached.points,
                        airobot = cached.airobot,
                        weather = cached.weather,
                        energy = cached.energy,
                        lux = cached.lux,
                        circulation = cached.circulation,
                        notifications = cached.notifications,
                        lastUpdated = cached.lastUpdated,
                        staleData = true
                    )
                }
            }
            startPolling()
        }
    }

    fun startPolling() {
        if (pollJob?.isActive == true) return
        pollJob = viewModelScope.launch {
            while (isActive) {
                val full = lastFullAt == 0L || System.currentTimeMillis() - lastFullAt > FULL_REFRESH_MS
                load(full)
                delay(settings.refreshSeconds.coerceIn(15, 300) * 1000L)
            }
        }
    }

    fun stopPolling() {
        pollJob?.cancel()
        pollJob = null
    }

    fun refresh(manual: Boolean = false) {
        if (manual) lastWeatherAt = 0L
        if (refreshJob?.isActive == true) return
        refreshJob = viewModelScope.launch {
            load(manual || lastFullAt == 0L || System.currentTimeMillis() - lastFullAt > FULL_REFRESH_MS)
        }
    }

    private suspend fun load(full: Boolean) {
        _state.update { it.copy(refreshing = true) }
        try {
            val status = api.status()
            val systems = if (systemId == null || deviceId == null) api.systems() else null
            val system = systems?.firstOrNull() ?: _state.value.system
            val device = system?.devices?.firstOrNull() ?: _state.value.device
            if (system == null || device == null) throw ApiException("Seadet ei leitud.")

            systemId = system.systemId
            deviceId = device.id

            val pointsResult = runCatching { api.points(device.id) }
            val points = pointsResult.getOrElse { _state.value.points }
            val pointsError = pointsResult.exceptionOrNull()?.message

            val airobot = runCatching { api.airobot() }.getOrNull() ?: _state.value.airobot
            var weather = _state.value.weather
            var energy = _state.value.energy
            var lux = _state.value.lux
            var circulation = _state.value.circulation
            var notifications = _state.value.notifications

            if (weather == null || full ||
                System.currentTimeMillis() - lastWeatherAt > WEATHER_REFRESH_MS
            ) {
                val weatherResult = runCatching { api.weather() }
                weather = weatherResult.getOrNull() ?: weather
                if (weatherResult.isSuccess) lastWeatherAt = System.currentTimeMillis()
            }
            if (full || energy == null) {
                energy = runCatching { api.energy(device.id, 30) }.getOrNull() ?: energy
            }
            if (full || lux == null) {
                lux = runCatching { api.luxtronik() }.getOrNull() ?: lux
            }
            if (full || circulation == null) {
                circulation = runCatching { api.circulation() }.getOrNull() ?: circulation
            }
            if (full || notifications.isEmpty()) {
                notifications = runCatching { api.notifications(system.systemId) }
                    .getOrNull()?.notifications ?: notifications
            }

            if (full) lastFullAt = System.currentTimeMillis()
            _state.update {
                it.copy(
                    loading = false,
                    refreshing = false,
                    status = status,
                    system = system,
                    device = device,
                    points = points,
                    airobot = airobot,
                    weather = weather,
                    energy = energy,
                    lux = lux,
                    circulation = circulation,
                    notifications = notifications,
                    lastUpdated = System.currentTimeMillis(),
                    staleData = false,
                    error = pointsError,
                    ventError = null
                )
            }
            saveCache()
        } catch (e: Exception) {
            _state.update {
                it.copy(
                    loading = false,
                    refreshing = false,
                    error = e.message ?: "Andmete laadimine ebaõnnestus.",
                    staleData = it.lastUpdated != null
                )
            }
        }
    }

    private suspend fun saveCache() {
        val snapshotState = _state.value
        if (snapshotState.lastUpdated == null) return
        val snapshot = CachedState(
            status = snapshotState.status,
            system = snapshotState.system,
            device = snapshotState.device,
            points = snapshotState.points,
            airobot = snapshotState.airobot,
            weather = snapshotState.weather,
            energy = snapshotState.energy,
            lux = snapshotState.lux,
            circulation = snapshotState.circulation,
            notifications = snapshotState.notifications.take(50),
            lastUpdated = snapshotState.lastUpdated
        )
        withContext(Dispatchers.IO) { cache.save(snapshot) }
    }

    fun updateServerUrl(value: String) {
        val clean = value.trim().trimEnd('/')
        if (clean.isBlank()) return
        settings.serverUrl = clean
        cache.clear()
        systemId = null
        deviceId = null
        lastFullAt = 0L
        lastWeatherAt = 0L
        _state.update {
            it.copy(
                serverUrl = settings.serverUrl,
                loading = true,
                staleData = false,
                error = null,
                status = null,
                system = null,
                device = null,
                points = emptyList(),
                airobot = null,
                weather = null,
                energy = null,
                lux = null,
                circulation = null,
                notifications = emptyList(),
                lastUpdated = null
            )
        }
        refresh(manual = true)
    }

    fun updatePrice(value: Double) {
        settings.price = value
        _state.update { it.copy(price = settings.price) }
    }

    fun updateRefreshSeconds(value: Int) {
        settings.refreshSeconds = value
        _state.update { it.copy(refreshSeconds = settings.refreshSeconds) }
        stopPolling()
        startPolling()
    }

    fun savedScreen(): String = settings.lastScreen

    fun saveScreen(name: String) {
        settings.lastScreen = name
    }

    fun sendVentilation(request: VentControlRequest) {
        if (_state.value.ventBusy) return
        viewModelScope.launch {
            _state.update { it.copy(ventBusy = true, ventError = null, ventNotice = null) }
            try {
                val view = api.ventilationControl(request)
                val notice = when (request.mode) {
                    "auto" -> "Automaatrežiim on nüüd aktiivne."
                    "manual" -> "Manuaalne kiirus ${request.fanLevel ?: "—"} on rakendatud."
                    "boost" -> "Õhutus ${request.minutes ?: "—"} minutiks on rakendatud."
                    "overpressure" -> "Ülerõhk ${request.minutes ?: "—"} minutiks on rakendatud."
                    else -> "Ventilatsiooni käsk on rakendatud."
                }
                _state.update {
                    it.copy(
                        airobot = view,
                        ventBusy = false,
                        ventError = null,
                        ventNotice = notice,
                        lastUpdated = System.currentTimeMillis(),
                        staleData = false
                    )
                }
                saveCache()
                noticeJob?.cancel()
                noticeJob = viewModelScope.launch {
                    delay(6_000)
                    _state.update { it.copy(ventNotice = null) }
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        ventBusy = false,
                        ventError = e.message ?: "Ventilatsiooni käsk ebaõnnestus."
                    )
                }
            }
        }
    }

    fun saveSnapshot() {
        if (_state.value.snapshotBusy) return
        viewModelScope.launch {
            _state.update {
                it.copy(snapshotBusy = true, snapshotFile = null, snapshotError = null)
            }
            try {
                val current = _state.value
                val snapshot = StateSnapshot(
                    savedAt = Instant.now().toString(),
                    appVersion = BuildConfig.VERSION_NAME,
                    serverUrl = current.serverUrl,
                    screen = settings.lastScreen,
                    lastUpdated = current.lastUpdated,
                    staleData = current.staleData,
                    status = current.status,
                    system = current.system,
                    device = current.device,
                    points = current.points,
                    airobot = current.airobot,
                    weather = current.weather,
                    energy = current.energy,
                    lux = current.lux,
                    circulation = current.circulation,
                    notifications = current.notifications,
                    settings = SnapshotSettingsDto(
                        price = round(current.price * 100.0) / 100.0,
                        refreshSeconds = current.refreshSeconds
                    )
                )
                val file = withContext(Dispatchers.IO) { snapshots.save(snapshot) }
                _state.update {
                    it.copy(snapshotBusy = false, snapshotFile = file.absolutePath)
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        snapshotBusy = false,
                        snapshotError = e.message ?: "Hetktõmmise salvestamine ebaõnnestus."
                    )
                }
            }
        }
    }

    override fun onCleared() {
        stopPolling()
        super.onCleared()
    }

    companion object {
        private const val FULL_REFRESH_MS = 5 * 60 * 1000L
        private const val WEATHER_REFRESH_MS = 10 * 60 * 1000L
    }
}
