package ee.soojus.tv

import ee.soojus.tv.ui.parseAlarmItems
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

class AlertsTest {
    @Test
    fun notificationsAreMappedAndSortedNewestFirst() {
        val raw = Json.parseToJsonElement(
            """
            [
              {"id":"a","status":"Active","header":"Filter","description":"Vaheta filter","alarmNumber":12,"createdDatetime":"2026-12-10T08:15:00Z"},
              {"id":"b","status":"Active","description":"Kõrge temperatuur","alarmNumber":7,"createdDatetime":"2026-12-11T19:40:00Z"}
            ]
            """.trimIndent()
        ).jsonArray.map { it.jsonObject }

        val rows = parseAlarmItems(raw)

        assertEquals(2, rows.size)
        assertEquals("Häire 7", rows.first().title)
        assertEquals("Kõrge temperatuur", rows.first().description)
        assertEquals("#7", rows.first().meta?.substringBefore(" · "))
        assertEquals("Filter", rows.last().title)
    }
}
