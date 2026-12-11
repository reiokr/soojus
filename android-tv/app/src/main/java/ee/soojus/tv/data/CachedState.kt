package ee.soojus.tv.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/** Viimane hea seis, et TV näitaks andmeid ka siis, kui server või Tailscale on maas. */
@Serializable
data class CachedState(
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
    val lastUpdated: Long? = null
)
