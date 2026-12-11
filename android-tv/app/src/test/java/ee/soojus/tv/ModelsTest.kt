package ee.soojus.tv

import ee.soojus.tv.data.AirobotViewDto
import ee.soojus.tv.data.CirculationDto
import ee.soojus.tv.data.EnergyReportDto
import ee.soojus.tv.data.LuxViewDto
import ee.soojus.tv.data.PointDto
import ee.soojus.tv.data.StatusDto
import ee.soojus.tv.data.SystemDto
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ModelsTest {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    @Test
    fun statusAndSystemsMatchTheServerShape() {
        val status = json.decodeFromString<StatusDto>(
            """{"configured":true,"connected":true,"lastCollected":"2026-12-11T18:31:03.530Z","appVersion":"1.0.0"}"""
        )
        assertTrue(status.configured)
        assertTrue(status.connected)
        assertEquals("1.0.0", status.appVersion)

        val systems = json.decodeFromString(
            ListSerializer(SystemDto.serializer()),
            """[{"systemId":"sys-1","name":"WZSV 92H3M","hasAlarm":false,"devices":[{"id":"dev-1","connectionState":"Connected","product":{"name":"WZSV 92H3M","serialNumber":"1"}}]}]"""
        )
        assertEquals("dev-1", systems.first().devices.first().id)
    }

    @Test
    fun pointsIncludeNumericValuesAndUnits() {
        val points = json.decodeFromString(
            ListSerializer(PointDto.serializer()),
            """[{"parameterId":"6","parameterName":"Tarbevesi- on","parameterUnit":"°C","value":43.3,"source":"direct"},{"parameterId":"70","parameterName":"Kompressor 1","value":1}]"""
        )
        assertEquals(43.3, points.first { it.parameterId == "6" }.numeric()!!, 0.0001)
        assertEquals(true, points.first { it.parameterId == "70" }.bool())
    }

    @Test
    fun airobotViewParsesModeSettingsAndSensors() {
        val view = json.decodeFromString<AirobotViewDto>(
            """{"configured":true,"host":"192.168.100.2","mode":"auto","modeText":"Automaatne","errors":[],"data":{"temperatures":{"extract":22,"supply":17.1,"outside":-1.3},"fans":{"supplyLevel":2,"extractLevel":2},"co2":570,"switches":{"power":true,"filterAlert":false},"settings":{"mode":1,"co2Setpoint":800,"manualFanLevel":6,"boostTimeout":300,"overpressureTimeout":1800}}}"""
        )
        assertTrue(view.configured)
        assertEquals("auto", view.mode)
        assertEquals(570, view.data?.co2)
        assertEquals(2, view.data?.fans?.supplyLevel)
        assertEquals(6, view.data?.settings?.manualFanLevel)
        assertEquals(22.0, view.data?.temperatures?.extract!!, 0.0001)
    }

    @Test
    fun energyAndLuxViewsParse() {
        val energy = json.decodeFromString<EnergyReportDto>(
            """{"source":"lux","electricKnown":true,"days":[{"day":"2026-12-11","electricKwh":16.8,"heatKwh":80.17,"cop":4.77}],"totals":{"electricKwh":425.64,"heatKwh":2204.24,"cop":5.18,"coverage":1}}"""
        )
        assertEquals(16.8, energy.days.first().electricKwh!!, 0.0001)
        assertEquals(5.18, energy.totals.cop!!, 0.0001)

        val lux = json.decodeFromString<LuxViewDto>(
            """{"configured":true,"primary":true,"errors":[],"data":{"temperatures":{"flow":36.1,"return":31.9,"hotWater":43.3,"hotWaterSet":45,"outdoor":-1.5},"outputs":{"compressor":true,"hotWaterPump":false},"power":{"acInput":0.955,"heatOutput":4.973}}}"""
        )
        assertTrue(lux.primary == true)
        assertEquals(43.3, lux.data?.temperatures?.hotWater!!, 0.0001)
        assertTrue(lux.data?.outputs?.compressor == true)
    }

    @Test
    fun circulationViewParses() {
        val view = json.decodeFromString<CirculationDto>(
            """{"configured":true,"zip":true,"program":1,"mode":"5+2","onMinutes":5,"offMinutes":10}"""
        )
        assertEquals("5+2", view.mode)
        assertEquals(5, view.onMinutes)
        assertEquals(10, view.offMinutes)
    }
}
