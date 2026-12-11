package ee.soojus.tv.data

import android.content.Context
import java.io.File
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import kotlinx.serialization.json.Json

/**
 * Salvestab kõigi ekraanide praeguse seisu loetavasse JSON-faili.
 * Failid on rakenduse välises privaatses kaustas, kust saab need ADB-ga kätte:
 * adb pull /sdcard/Android/data/ee.soojus.tv/files/snapshots/<fail>
 */
class SnapshotStore(context: Context) {
    private val baseDir = context.getExternalFilesDir(null) ?: context.filesDir
    private val json = Json {
        prettyPrint = true
        encodeDefaults = true
        explicitNulls = false
    }
    private val nameFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss")

    fun save(snapshot: StateSnapshot): File {
        val dir = File(baseDir, "snapshots").apply { mkdirs() }
        val file = File(dir, "soojus-seis-${nameFormatter.format(LocalDateTime.now())}.json")
        file.writeText(json.encodeToString(StateSnapshot.serializer(), snapshot))
        return file
    }
}
