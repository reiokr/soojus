package ee.soojus.tv

import ee.soojus.tv.data.SnapshotSettingsDto
import ee.soojus.tv.data.StateSnapshot
import ee.soojus.tv.data.WeatherDto
import ee.soojus.tv.data.WeatherPlaceDto
import ee.soojus.tv.data.WeatherViewDto
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class StateSnapshotTest {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
        prettyPrint = true
    }

    @Test
    fun snapshotRoundTripsWithWeatherAndSettings() {
        val snapshot = StateSnapshot(
            savedAt = "2026-12-11T22:30:00Z",
            appVersion = "0.3.0",
            serverUrl = "https://soojus.tail3bacb0.ts.net",
            screen = "WEATHER",
            lastUpdated = 1_766_000_000_000L,
            staleData = false,
            weather = WeatherViewDto(
                location = WeatherPlaceDto(name = "Pilka"),
                source = "Open-Meteo",
                weather = WeatherDto(
                    temperature = -2.3,
                    feelsLike = -7.0,
                    humidity = 92.0,
                    code = 73
                ),
                fetchedAt = 1_766_000_100_000L
            ),
            settings = SnapshotSettingsDto(price = 0.22, refreshSeconds = 30)
        )

        val restored = json.decodeFromString<StateSnapshot>(json.encodeToString(snapshot))

        assertEquals("WEATHER", restored.screen)
        assertEquals("Pilka", restored.weather?.location?.name)
        assertEquals(-2.3, restored.weather?.weather?.temperature!!, 0.0001)
        assertEquals(0.22, restored.settings?.price!!, 0.0001)
        assertEquals(1_766_000_000_000L, restored.lastUpdated)
    }
}
