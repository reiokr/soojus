package ee.soojus.tv

import java.time.LocalDate

/**
 * Jõulurežiimi reeglid.
 *
 * AUTO — kuusk ilmub 23.–26.12 (kord päevas, esimesel rakenduse avamisel)
 * ON   — kuusk ilmub alati (kasulik ka testides/demodes)
 * OFF  — kuusk ei ilmu
 */
object Christmas {
    const val AUTO = "AUTO"
    const val ON = "ON"
    const val OFF = "OFF"

    const val FIRST_DAY = 23
    const val LAST_DAY = 26

    val modes = listOf(AUTO, ON, OFF)

    fun active(mode: String, today: LocalDate = LocalDate.now()): Boolean = when (mode) {
        ON -> true
        OFF -> false
        else -> today.monthValue == 12 && today.dayOfMonth in FIRST_DAY..LAST_DAY
    }

    /**
     * Kas jõuluvaade tuleks praegu näidata?
     * ON  — alati (ka mitu korda päevas, hea demo/testimise jaoks)
     * AUTO — aknas 23.–26.12, kord päevas
     */
    fun shouldShow(mode: String, lastShown: String, today: LocalDate = LocalDate.now()): Boolean =
        when (mode) {
            ON -> true
            OFF -> false
            else -> active(mode, today) && lastShown != today.toString()
        }

    fun label(mode: String): String = when (mode) {
        ON -> "Sees"
        OFF -> "Väljas"
        else -> "Automaatne (23.–26.12)"
    }
}
