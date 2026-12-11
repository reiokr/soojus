package ee.soojus.tv

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import ee.soojus.tv.data.AirobotViewDto
import ee.soojus.tv.data.ApiClient
import ee.soojus.tv.data.ApiException
import ee.soojus.tv.data.CirculationDto
import ee.soojus.tv.data.DeviceDto
import ee.soojus.tv.data.EnergyReportDto
import ee.soojus.tv.data.LuxViewDto
import ee.soojus.tv.data.NotificationsDto
import ee.soojus.tv.data.PointDto
import ee.soojus.tv.data.SettingsStore
import ee.soojus.tv.data.StatusDto
import ee.soojus.tv.data.SystemDto
import ee.soojus.tv.data.VentControlRequest
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

data class SoojusState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val status: StatusDto? = null,
    val system: SystemDto? = null,
    val device: DeviceDto? = null,
    val points: List<PointDto> = emptyList(),
    val airobot: AirobotViewDto? = null,
    val energy: EnergyReportDto? = null,
    val lux: LuxViewDto? = null,
    val circulation: CirculationDto? = null,
    val notifications: List<JsonObject> = emptyList(),
    val lastUpdated: Long? = null,
    val error: String? = null,
    val ventBusy: Boolean = false,
    val ventError: String? = null,
    val serverUrl: String = "",
    val price: Double = SettingsStore.DEFAULT_PRICE,
    val refreshSeconds: Int = SettingsStore.DEFAULT_REFRESH_SECONDS
)

class SoojusViewModel(application: Application) : AndroidViewModel(application) {
    private val settings = SettingsStore(application)
    private val api = ApiClient(settings)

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
    private var lastFullAt = 0L
    private var deviceId: String? = null
    private var systemId: String? = null

    init {
        startPolling()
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
        if (refreshJob?.isActive == true) return
        refreshJob = viewModelScope.launch {
            load(manual || lastFullAt == 0L || System.currentTimeMillis() - lastFullAt > FULL_REFRESH_MS)
        }
    }

    private suspend fun load(full: Boolean) {
        _state.update { it.copy(refreshing = true, error = null) }
        try {
            val status = api.status()
            val systems = if (systemId == null || deviceId == null) api.systems() else null
            val system = systems?.firstOrNull() ?: _state.value.system
            val device = system?.devices?.firstOrNull() ?: _state.value.device
            if (system == null || device == null) throw ApiException("Seadet ei leitud.")

            systemId = system.systemId
            deviceId = device.id

            val pointsResult = runCatching { api.points(device.id) }
            val points = pointsResult.getOrElse { emptyList() }
            val pointsError = pointsResult.exceptionOrNull()?.message

            val airobot = runCatching { api.airobot() }.getOrNull()
            var energy = _state.value.energy
            var lux = _state.value.lux
            var circulation = _state.value.circulation
            var notifications = _state.value.notifications

            if (full || energy == null) {
                energy = runCatching { api.energy(device.id, 30) }.getOrNull()
            }
            if (full || lux == null) {
                lux = runCatching { api.luxtronik() }.getOrNull()
            }
            if (full || circulation == null) {
                circulation = runCatching { api.circulation() }.getOrNull()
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
                    energy = energy,
                    lux = lux,
                    circulation = circulation,
                    notifications = notifications,
                    lastUpdated = System.currentTimeMillis(),
                    error = pointsError,
                    ventError = null
                )
            }
        } catch (e: Exception) {
            _state.update {
                it.copy(
                    loading = false,
                    refreshing = false,
                    error = e.message ?: "Andmete laadimine ebaõnnestus."
                )
            }
        }
    }

    fun updateServerUrl(value: String) {
        settings.serverUrl = value
        systemId = null
        deviceId = null
        lastFullAt = 0L
        _state.update {
            it.copy(
                serverUrl = settings.serverUrl,
                loading = true,
                error = null,
                points = emptyList(),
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

    fun sendVentilation(request: VentControlRequest) {
        if (_state.value.ventBusy) return
        viewModelScope.launch {
            _state.update { it.copy(ventBusy = true, ventError = null) }
            try {
                val view = api.ventilationControl(request)
                _state.update {
                    it.copy(
                        airobot = view,
                        ventBusy = false,
                        ventError = null,
                        lastUpdated = System.currentTimeMillis()
                    )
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

    override fun onCleared() {
        stopPolling()
        super.onCleared()
    }

    companion object {
        private const val FULL_REFRESH_MS = 5 * 60 * 1000L
    }
}
