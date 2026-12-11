package ee.soojus.tv.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/** Kõigi ekraanide praegune seis, mille kasutaja saab Seadetest JSON-faili salvestada. */
@Serializable
data class StateSnapshot(
    val savedAt: String,
    val appVersion: String,
    val serverUrl: String,
    val screen: String? = null,
    val lastUpdated: Long? = null,
    val staleData: Boolean = false,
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
    val settings: SnapshotSettingsDto? = null
)

@Serializable
data class SnapshotSettingsDto(
    val price: Double,
    val refreshSeconds: Int
)
