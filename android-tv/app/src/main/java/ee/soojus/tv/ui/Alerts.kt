package ee.soojus.tv.ui

import ee.soojus.tv.SoojusState
import ee.soojus.tv.util.formatDateTime
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

enum class AlertSeverity { ERROR, WARNING, INFO }

data class AlertRow(
    val title: String,
    val description: String? = null,
    val meta: String? = null,
    val severity: AlertSeverity = AlertSeverity.WARNING
)

private fun JsonObject.text(key: String): String? = runCatching {
    get(key)?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
}.getOrNull()

/** myUplinki teavituste põhjal loetav nimekiri. */
fun parseAlarmItems(notifications: List<JsonObject>): List<AlertRow> =
    notifications
        .sortedByDescending { it.text("createdDatetime") ?: "" }
        .map { notification ->
            val number = notification.text("alarmNumber")
            val created = notification.text("createdDatetime")
            AlertRow(
                title = notification.text("header") ?: "Häire ${number ?: ""}".trim(),
                description = notification.text("description"),
                meta = listOfNotNull(
                    number?.let { "#$it" },
                    created?.let { formatDateTime(it) }
                ).joinToString(" · ").ifBlank { null },
                severity = AlertSeverity.ERROR
            )
        }

fun SoojusState.alertRows(): List<AlertRow> = buildList {
    addAll(parseAlarmItems(notifications))

    if (airobot?.data?.switches?.filterAlert == true) {
        add(
            AlertRow(
                title = "Ventilatsiooni filter vajab vahetust",
                description = "Filtri kasutusaeg on ületanud seadistatud intervalli.",
                meta = "Ventilatsioon",
                severity = AlertSeverity.WARNING
            )
        )
    }

    airobot?.errors?.forEach { error ->
        add(
            AlertRow(
                title = error,
                description = "Ventilatsiooniseade teatas veast.",
                meta = "Ventilatsioon",
                severity = AlertSeverity.ERROR
            )
        )
    }

    val uniquePumpErrors = lux?.errors.orEmpty()
        .distinctBy { "${it.code}:${it.name}" }
        .take(3)

    uniquePumpErrors.forEach { error ->
        add(
            AlertRow(
                title = "Varasem pumba viga ${error.code ?: "—"}" +
                    (error.name?.let { ": $it" } ?: ""),
                description = "Seadme logist leitud varasem viga, mitte aktiivne häire.",
                meta = listOfNotNull(
                    error.time?.let { formatDateTime(it) },
                    "Luxtronik"
                ).joinToString(" · "),
                severity = AlertSeverity.WARNING
            )
        )
    }
}

/** Menüü märgi jaoks ainult aktiivsed teated, mitte ajaloolised pumba vead. */
fun SoojusState.alertBadgeCount(): Int {
    val active = notifications.size +
        (airobot?.errors?.size ?: 0) +
        (if (airobot?.data?.switches?.filterAlert == true) 1 else 0)
    return if (active == 0 && system?.hasAlarm == true) 1 else active
}
