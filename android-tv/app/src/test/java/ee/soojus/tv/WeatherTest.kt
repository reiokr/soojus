package ee.soojus.tv

import ee.soojus.tv.data.WeatherHourDto
import ee.soojus.tv.ui.WeatherKind
import ee.soojus.tv.ui.dewPoint
import ee.soojus.tv.ui.weatherKind
import ee.soojus.tv.ui.weatherLabel
import ee.soojus.tv.ui.weatherOutlook
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class WeatherTest {
    @Test
    fun weatherCodesMapToKindsAndLabels() {
        assertEquals(WeatherKind.CLEAR, weatherKind(0))
        assertEquals(WeatherKind.PARTLY, weatherKind(2))
        assertEquals(WeatherKind.CLOUDY, weatherKind(3))
        assertEquals(WeatherKind.FOG, weatherKind(45))
        assertEquals(WeatherKind.DRIZZLE, weatherKind(53))
        assertEquals(WeatherKind.RAIN, weatherKind(65))
        assertEquals(WeatherKind.SNOW, weatherKind(73))
        assertEquals(WeatherKind.STORM, weatherKind(95))

        assertEquals("selge", weatherLabel(0))
        assertEquals("lumi", weatherLabel(73))
        assertEquals("äike", weatherLabel(95))
        assertEquals("teadmata", weatherLabel(1234))
    }

    @Test
    fun outlookFindsColdestWarmestAndRainStart() {
        val hourly = listOf(
            WeatherHourDto(time = "2026-12-11T22:00", temperature = -2.0, precipitation = 0.0, rainChance = 5.0),
            WeatherHourDto(time = "2026-12-12T03:00", temperature = -6.0, precipitation = 0.0, rainChance = 10.0),
            WeatherHourDto(time = "2026-12-12T14:00", temperature = 1.0, precipitation = 0.0, rainChance = 20.0),
            WeatherHourDto(time = "2026-12-12T18:00", temperature = -1.0, precipitation = 0.4, rainChance = 80.0)
        )

        val outlook = weatherOutlook(hourly)

        assertNotNull(outlook)
        assertEquals(-6.0, outlook!!.minTemp, 0.0001)
        assertEquals("2026-12-12T03:00", outlook.minTime)
        assertEquals(1.0, outlook.maxTemp, 0.0001)
        assertEquals("2026-12-12T14:00", outlook.maxTime)
        assertEquals("2026-12-12T18:00", outlook.rainStart)
        assertEquals(0.4, outlook.rainTotal, 0.0001)
    }

    @Test
    fun dewPointUsesTemperatureAndHumidity() {
        val dew = dewPoint(20.0, 50.0)
        assertNotNull(dew)
        assertEquals(9.3, dew!!, 0.3)
    }
}
