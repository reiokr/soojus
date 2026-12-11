package ee.soojus.tv.util

import ee.soojus.tv.data.EnergyDayDto
import java.time.LocalDate

data class EnergyForecast(
    val monthKwh: Double,
    val todayKwh: Double?,
    val averageDailyKwh: Double,
    val forecastKwh: Double,
    val elapsedDays: Int,
    val daysInMonth: Int,
    val price: Double?,
    val forecastCost: Double?
)

/**
 * Lihtne kuu prognoos TV jaoks: kuu algusest mõõdetud kWh + senine keskmine päevatarbimine
 * järelejäänud päevade kohta. See ei kasuta ilmaprognoosi ega veebi täpset tariifi.
 */
fun forecastEnergy(
    days: List<EnergyDayDto>,
    today: LocalDate = LocalDate.now(),
    price: Double? = null
): EnergyForecast? {
    val prefix = isoMonthPrefix(today)
    val monthDays = days.filter { it.day.startsWith(prefix) }
    if (monthDays.isEmpty()) return null

    val monthKwh = monthDays.sumOf { it.electricKwh ?: 0.0 }
    if (monthKwh <= 0.0) return null

    val elapsedDays = today.dayOfMonth.coerceAtLeast(1)
    val daysInMonth = today.lengthOfMonth()
    val remainingDays = (daysInMonth - elapsedDays).coerceAtLeast(0)
    val averageDaily = monthKwh / elapsedDays
    val forecastKwh = monthKwh + averageDaily * remainingDays
    val todayKwh = days.firstOrNull { it.day == today.toString() }?.electricKwh
    val cost = price?.takeIf { it > 0.0 }?.let { forecastKwh * it }

    return EnergyForecast(
        monthKwh = monthKwh,
        todayKwh = todayKwh,
        averageDailyKwh = averageDaily,
        forecastKwh = forecastKwh,
        elapsedDays = elapsedDays,
        daysInMonth = daysInMonth,
        price = price,
        forecastCost = cost
    )
}
