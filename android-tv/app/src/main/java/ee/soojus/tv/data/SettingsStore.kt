package ee.soojus.tv.data

import android.content.Context
import ee.soojus.tv.BuildConfig

class SettingsStore(context: Context) {
    private val prefs = context.getSharedPreferences("soojus_tv", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = prefs.getString(KEY_SERVER_URL, BuildConfig.DEFAULT_SERVER_URL)?.trimEnd('/')
            ?: BuildConfig.DEFAULT_SERVER_URL
        set(value) {
            val clean = value.trim().trimEnd('/')
            if (clean.isNotBlank()) prefs.edit().putString(KEY_SERVER_URL, clean).apply()
        }

    /** Lihtne hinnanguline elektrihind TV kuuprognoosi jaoks. Täpne tariif jääb veebirakendusse. */
    var price: Double
        get() = prefs.getFloat(KEY_PRICE, DEFAULT_PRICE.toFloat()).toDouble()
        set(value) {
            prefs.edit().putFloat(KEY_PRICE, value.coerceIn(0.01, 2.0).toFloat()).apply()
        }

    var refreshSeconds: Int
        get() = prefs.getInt(KEY_REFRESH, DEFAULT_REFRESH_SECONDS)
        set(value) {
            prefs.edit().putInt(KEY_REFRESH, value.coerceIn(15, 300)).apply()
        }

    /** Viimati avatud ekraan, et rakendus jätkaks sealt, kus selle sulgesid. */
    var lastScreen: String
        get() = prefs.getString(KEY_LAST_SCREEN, "HOME") ?: "HOME"
        set(value) {
            prefs.edit().putString(KEY_LAST_SCREEN, value).apply()
        }

    companion object {
        private const val KEY_SERVER_URL = "serverUrl"
        private const val KEY_PRICE = "price"
        private const val KEY_REFRESH = "refreshSeconds"
        private const val KEY_LAST_SCREEN = "lastScreen"
        const val DEFAULT_PRICE = 0.22
        const val DEFAULT_REFRESH_SECONDS = 30
    }
}
