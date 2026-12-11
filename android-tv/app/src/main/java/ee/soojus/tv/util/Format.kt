package ee.soojus.tv.util

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val etLocale = Locale("et", "EE")
private val timeFormatter = DateTimeFormatter.ofPattern("HH:mm", etLocale)
private val timestampFormatter = DateTimeFormatter.ofPattern("HH:mm:ss", etLocale)
private val dateTimeFormatter = DateTimeFormatter.ofPattern("dd.MM HH:mm", etLocale)
private val dayFormatter = DateTimeFormatter.ofPattern("dd.MM", etLocale)

fun formatNumber(value: Double?, digits: Int = 1, fallback: String = "—"): String =
    if (value == null || value.isNaN() || value.isInfinite()) fallback
    else String.format(etLocale, "%.${digits}f", value)

fun formatNumber(value: Int?, fallback: String = "—"): String =
    value?.toString() ?: fallback

fun formatValue(value: Double?, unit: String? = null, digits: Int = 1): String {
    val text = formatNumber(value, digits)
    return if (text == "—" || unit.isNullOrBlank()) text else "$text $unit"
}

fun formatValue(value: Int?, unit: String? = null): String {
    val text = formatNumber(value)
    return if (text == "—" || unit.isNullOrBlank()) text else "$text $unit"
}

fun formatTime(iso: String?): String = runCatching {
    Instant.parse(iso).atZone(ZoneId.systemDefault()).format(timeFormatter)
}.getOrDefault("—")

fun formatDateTime(iso: String?): String {
    if (iso.isNullOrBlank()) return "—"
    return runCatching {
        OffsetDateTime.parse(iso).atZoneSameInstant(ZoneId.systemDefault()).format(dateTimeFormatter)
    }.recoverCatching {
        Instant.parse(iso).atZone(ZoneId.systemDefault()).format(dateTimeFormatter)
    }.recoverCatching {
        LocalDateTime.parse(iso).format(dateTimeFormatter)
    }.getOrDefault(iso)
}

fun formatTimestamp(epochMs: Long?): String = runCatching {
    LocalDateTime.ofInstant(Instant.ofEpochMilli(epochMs!!), ZoneId.systemDefault())
        .format(timestampFormatter)
}.getOrDefault("—")

fun formatDay(day: String?): String = runCatching { LocalDate.parse(day).format(dayFormatter) }
    .getOrDefault("—")

fun formatMonth(month: String?): String = month ?: "—"

fun isoMonthPrefix(date: LocalDate = LocalDate.now()): String =
    "%04d-%02d".format(etLocale, date.year, date.monthValue)

fun formatPrice(value: Double?): String =
    if (value == null) "—" else String.format(etLocale, "%.2f €/kWh", value)
