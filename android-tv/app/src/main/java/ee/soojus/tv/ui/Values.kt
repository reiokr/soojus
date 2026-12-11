package ee.soojus.tv.ui

import ee.soojus.tv.SoojusState
import ee.soojus.tv.data.LuxErrorDto
import ee.soojus.tv.data.PointDto
import java.time.Instant

fun List<PointDto>.point(id: String): PointDto? = firstOrNull { it.parameterId == id }

fun List<PointDto>.num(id: String): Double? = point(id)?.numeric()

fun SoojusState.outdoor(): Double? = points.num("5") ?: lux?.data?.temperatures?.outdoor

fun SoojusState.outdoorAverage(): Double? = points.num("39") ?: lux?.data?.temperatures?.outdoorAverage

fun SoojusState.indoor(): Double? = airobot?.data?.temperatures?.extract

fun SoojusState.dhw(): Double? = points.num("6") ?: lux?.data?.temperatures?.hotWater

fun SoojusState.dhwTarget(): Double? = points.num("7") ?: lux?.data?.temperatures?.hotWaterSet

fun SoojusState.supply(): Double? = points.num("0") ?: lux?.data?.temperatures?.flow

fun SoojusState.returnTemp(): Double? = points.num("1") ?: lux?.data?.temperatures?.`return`

fun SoojusState.returnTarget(): Double? = points.num("2") ?: lux?.data?.temperatures?.returnSet

fun SoojusState.buffer(): Double? = points.num("3") ?: lux?.data?.temperatures?.buffer

fun SoojusState.powerKw(): Double? = points.num("21") ?: lux?.data?.power?.heatOutput

fun SoojusState.electricKw(): Double? = lux?.data?.power?.acInput

fun SoojusState.compressorOn(): Boolean =
    points.num("70")?.let { it > 0.5 } ?: (lux?.data?.outputs?.compressor == true)

fun SoojusState.cop30d(): Double? = energy?.totals?.cop

fun SoojusState.energyToday(): Double? {
    val today = java.time.LocalDate.now().toString()
    return energy?.days?.firstOrNull { it.day == today }?.electricKwh
}

fun SoojusState.alarmCount(): Int {
    if (notifications.isNotEmpty()) return notifications.size
    return if (system?.hasAlarm == true) 1 else 0
}

fun SoojusState.recentPumpError(): LuxErrorDto? {
    val error = lux?.errors?.firstOrNull() ?: return null
    val time = runCatching { Instant.parse(error.time) }.getOrNull() ?: return null
    val age = java.time.Duration.between(time, Instant.now())
    return error.takeIf { age.toHours() in 0..24 }
}

fun SoojusState.connected(): Boolean =
    status?.connected == true || lux?.primary == true || points.isNotEmpty()

fun SoojusState.dataSource(): String = when {
    lux?.primary == true -> "Pump otse"
    status?.connected == true -> "myUplink"
    else -> "—"
}
