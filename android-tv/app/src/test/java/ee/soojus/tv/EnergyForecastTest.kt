package ee.soojus.tv

import ee.soojus.tv.data.EnergyDayDto
import ee.soojus.tv.util.forecastEnergy
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class EnergyForecastTest {
    @Test
    fun forecastUsesMonthToDateAndRemainingDays() {
        val today = LocalDate.of(2026, 12, 11)
        val days = listOf(
            EnergyDayDto(day = "2026-12-01", electricKwh = 10.0),
            EnergyDayDto(day = "2026-12-02", electricKwh = 12.0),
            EnergyDayDto(day = "2026-12-11", electricKwh = 5.0),
            EnergyDayDto(day = "2026-11-30", electricKwh = 99.0)
        )

        val forecast = forecastEnergy(days, today, 0.22)!!

        assertEquals(27.0, forecast.monthKwh, 0.0001)
        assertEquals(5.0, forecast.todayKwh!!, 0.0001)
        assertEquals(27.0 / 11.0, forecast.averageDailyKwh, 0.0001)
        assertEquals(27.0 + (27.0 / 11.0) * 20.0, forecast.forecastKwh, 0.0001)
        assertEquals(forecast.forecastKwh * 0.22, forecast.forecastCost!!, 0.0001)
    }

    @Test
    fun forecastIsUnavailableWithoutCurrentMonthData() {
        val today = LocalDate.of(2026, 12, 11)
        assertNull(forecastEnergy(listOf(EnergyDayDto("2026-11-30", 10.0)), today, 0.22))
        assertNull(forecastEnergy(emptyList(), today, 0.22))
    }
}
