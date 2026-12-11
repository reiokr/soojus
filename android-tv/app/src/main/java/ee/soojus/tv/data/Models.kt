package ee.soojus.tv.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull

@Serializable
data class StatusDto(
    val configured: Boolean = false,
    val connected: Boolean = false,
    val appVersion: String? = null,
    val lastCollected: String? = null,
    val collectorError: String? = null
)

@Serializable
data class SystemDto(
    val systemId: String,
    val name: String? = null,
    val hasAlarm: Boolean = false,
    val devices: List<DeviceDto> = emptyList()
)

@Serializable
data class DeviceDto(
    val id: String,
    val connectionState: String? = null,
    val product: ProductDto? = null
)

@Serializable
data class ProductDto(
    val name: String? = null,
    val serialNumber: String? = null
)

@Serializable
data class PointDto(
    val parameterId: String,
    val parameterName: String? = null,
    val parameterUnit: String? = null,
    val value: JsonElement? = null,
    val strVal: String? = null,
    val timestamp: String? = null,
    val source: String? = null
) {
    fun numeric(): Double? = when (val v = value) {
        is JsonPrimitive -> v.doubleOrNull ?: v.contentOrNull?.replace(',', '.')?.toDoubleOrNull()
        else -> null
    }

    fun bool(): Boolean? = when (val v = value) {
        is JsonPrimitive -> v.booleanOrNull ?: when (v.contentOrNull) {
            "1", "true", "on" -> true
            "0", "false", "off" -> false
            else -> null
        }
        else -> null
    }
}

@Serializable
data class AirobotViewDto(
    val configured: Boolean = false,
    val host: String? = null,
    val time: String? = null,
    val error: String? = null,
    val data: AirobotDataDto? = null,
    val mode: String? = null,
    val modeText: String? = null,
    val errors: List<String> = emptyList(),
    val points: List<AirobotPointDto> = emptyList()
)

@Serializable
data class AirobotPointDto(
    val parameterId: String,
    val label: String? = null,
    val parameterUnit: String? = null,
    val value: JsonElement? = null
)

@Serializable
data class AirobotDataDto(
    val temperatures: AirobotTemperaturesDto = AirobotTemperaturesDto(),
    val humidity: AirobotHumidityDto = AirobotHumidityDto(),
    val co2: Int? = null,
    val voc: Int? = null,
    val pm25: Int? = null,
    val fans: AirobotFansDto = AirobotFansDto(),
    val airflow: AirobotAirflowDto = AirobotAirflowDto(),
    val heatRecovery: Int? = null,
    val settings: AirobotSettingsDto = AirobotSettingsDto(),
    val switches: AirobotSwitchesDto = AirobotSwitchesDto()
)

@Serializable
data class AirobotTemperaturesDto(
    val extract: Double? = null,
    val supply: Double? = null,
    val outside: Double? = null,
    val exhaust: Double? = null,
    val extra: Double? = null
)

@Serializable
data class AirobotHumidityDto(
    val extract: Double? = null,
    val supply: Double? = null,
    val outside: Double? = null,
    val exhaust: Double? = null,
    val extra: Double? = null
)

@Serializable
data class AirobotFansDto(
    val supplyLevel: Int? = null,
    val extractLevel: Int? = null,
    val supplyRpm: Int? = null,
    val extractRpm: Int? = null
)

@Serializable
data class AirobotAirflowDto(
    val supply: Int? = null,
    val extract: Int? = null
)

@Serializable
data class AirobotSettingsDto(
    val mode: Int? = null,
    val humiditySetpoint: Double? = null,
    val co2Setpoint: Int? = null,
    val manualFanLevel: Int? = null,
    val overpressureFanLevel: Int? = null,
    val boostTimeout: Int? = null,
    val overpressureTimeout: Int? = null,
    val filterInterval: Int? = null,
    val filterElapsed: Int? = null,
    val vocSetpoint: Int? = null,
    val pmSetpoint: Int? = null
)

@Serializable
data class AirobotSwitchesDto(
    val power: Boolean? = null,
    val bypass: Boolean? = null,
    val boost: Boolean? = null,
    val overpressure: Boolean? = null,
    val filterAlert: Boolean? = null,
    val humidityControl: Boolean? = null,
    val vocControl: Boolean? = null,
    val pmControl: Boolean? = null
)

@Serializable
data class EnergyReportDto(
    val from: String? = null,
    val to: String? = null,
    val source: String? = null,
    val electricKnown: Boolean = false,
    val days: List<EnergyDayDto> = emptyList(),
    val totals: EnergyTotalsDto = EnergyTotalsDto(),
    val ventilation: VentilationDto? = null
)

@Serializable
data class EnergyDayDto(
    val day: String,
    val electricKwh: Double? = null,
    val heatKwh: Double? = null,
    val cop: Double? = null,
    val outdoor: Double? = null,
    val coverage: Double? = null
)

@Serializable
data class EnergyTotalsDto(
    val electricKwh: Double? = null,
    val heatKwh: Double? = null,
    val hours: Double? = null,
    val cop: Double? = null,
    val coverage: Double? = null
)

@Serializable
data class VentilationDto(
    val kwh: Double? = null,
    val coverage: Double? = null
)

@Serializable
data class LuxViewDto(
    val configured: Boolean = false,
    val host: String? = null,
    val time: String? = null,
    val error: String? = null,
    val data: LuxDataDto? = null,
    val errors: List<LuxErrorDto> = emptyList(),
    val errors7d: Int? = null,
    val primary: Boolean? = null,
    val usageNotice: JsonElement? = null
)

@Serializable
data class LuxDataDto(
    val temperatures: LuxTemperaturesDto = LuxTemperaturesDto(),
    val outputs: LuxOutputsDto = LuxOutputsDto(),
    val power: LuxPowerDto = LuxPowerDto()
)

@Serializable
data class LuxTemperaturesDto(
    val flow: Double? = null,
    val `return`: Double? = null,
    val returnSet: Double? = null,
    val buffer: Double? = null,
    val hotGas: Double? = null,
    val outdoor: Double? = null,
    val outdoorAverage: Double? = null,
    val hotWater: Double? = null,
    val hotWaterSet: Double? = null,
    val brineIn: Double? = null,
    val brineOut: Double? = null
)

@Serializable
data class LuxOutputsDto(
    val hotWaterPump: Boolean = false,
    val heatingPump: Boolean = false,
    val brinePump: Boolean = false,
    val compressor: Boolean = false
)

@Serializable
data class LuxPowerDto(
    val acInput: Double? = null,
    val heatOutput: Double? = null
)

@Serializable
data class LuxErrorDto(
    val time: String? = null,
    val code: Int? = null,
    val name: String? = null
)

@Serializable
data class CirculationDto(
    val configured: Boolean = false,
    val zip: Boolean? = null,
    val program: Int? = null,
    val mode: String? = null,
    val onMinutes: Int? = null,
    val offMinutes: Int? = null
)

@Serializable
data class NotificationsDto(
    val notifications: List<JsonObject> = emptyList(),
    val numItems: Int? = null
)

@Serializable
data class VentControlRequest(
    val mode: String,
    val fanLevel: Int? = null,
    val minutes: Int? = null,
    val co2Setpoint: Int? = null
)
