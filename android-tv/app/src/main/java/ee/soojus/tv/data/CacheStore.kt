package ee.soojus.tv.data

import android.content.Context
import java.io.File
import kotlinx.serialization.json.Json

/**
 * Viimane õnnestunud serveriseis kettal. Kui server või Tailscale on maas,
 * saab TV näidata viimaseid teadaolevaid väärtusi ning märget andmete vananemise kohta.
 */
class CacheStore(context: Context) {
    private val file = File(context.filesDir, "soojus-last-state.json")
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    fun load(): CachedState? = runCatching {
        if (!file.exists()) return null
        json.decodeFromString<CachedState>(file.readText())
    }.getOrNull()

    fun save(state: CachedState) {
        runCatching {
            val tmp = File(file.parentFile, "${file.name}.tmp")
            tmp.writeText(json.encodeToString(state))
            if (!tmp.renameTo(file)) {
                file.delete()
                check(tmp.renameTo(file))
            }
        }
    }

    fun clear() {
        runCatching { file.delete() }
    }
}
