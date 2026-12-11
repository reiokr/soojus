package ee.soojus.tv

import ee.soojus.tv.data.CachedState
import ee.soojus.tv.data.PointDto
import ee.soojus.tv.data.StatusDto
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

class CacheStateTest {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    @Test
    fun cachedStateRoundTrips() {
        val cached = CachedState(
            status = StatusDto(configured = true, connected = true, appVersion = "1.0.0"),
            points = listOf(
                PointDto(parameterId = "6", parameterName = "Tarbevesi", value = JsonPrimitive(43.3)),
                PointDto(parameterId = "0", parameterName = "Küte", value = JsonPrimitive(31.2))
            ),
            lastUpdated = 1_766_000_000_000L
        )

        val restored = json.decodeFromString<CachedState>(json.encodeToString(cached))

        assertEquals("1.0.0", restored.status?.appVersion)
        assertEquals(2, restored.points.size)
        assertEquals(43.3, restored.points.first().numeric()!!, 0.0001)
        assertEquals(1_766_000_000_000L, restored.lastUpdated)
    }
}
