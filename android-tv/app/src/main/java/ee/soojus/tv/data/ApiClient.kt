package ee.soojus.tv.data

import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URLEncoder
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.serializer
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class ApiException(message: String, cause: Throwable? = null) : Exception(message, cause)

class ApiClient(private val settings: SettingsStore) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(25, TimeUnit.SECONDS)
        .build()

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
        explicitNulls = false
    }

    private fun baseUrl() = settings.serverUrl.trimEnd('/')

    private fun origin(): String = runCatching {
        val uri = URI(baseUrl())
        "${uri.scheme}://${uri.authority}"
    }.getOrElse { baseUrl() }

    private fun enc(value: String) = URLEncoder.encode(value, "UTF-8")

    private suspend fun <T> get(path: String, deserializer: DeserializationStrategy<T>): T =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(baseUrl() + path)
                .get()
                .build()
            execute(request, deserializer)
        }

    private suspend fun <T> post(
        path: String,
        body: String,
        deserializer: DeserializationStrategy<T>
    ): T = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url(baseUrl() + path)
            .header("Origin", origin())
            .header("X-Soojus-Request", "1")
            .post(body.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        execute(request, deserializer)
    }

    private fun <T> execute(request: Request, deserializer: DeserializationStrategy<T>): T {
        val response = try {
            client.newCall(request).execute()
        } catch (e: UnknownHostException) {
            throw ApiException(
                "Serverit ei leitud. Kontrolli Tailscale'i ühendust ja serveri URL-i.",
                e
            )
        } catch (e: SocketTimeoutException) {
            throw ApiException("Server ei vastanud õigeaegselt. Proovi uuesti.", e)
        } catch (e: ConnectException) {
            throw ApiException("Serveriga ei saanud ühendust. Kontrolli, kas Soojuse server töötab.", e)
        } catch (e: IOException) {
            throw ApiException("Võrguühenduse viga. Kontrolli Tailscale'i ja võrguühendust.", e)
        }

        response.use {
            val text = it.body?.string().orEmpty()
            if (!it.isSuccessful) {
                val serverMessage = runCatching {
                    json.parseToJsonElement(text).jsonObject["error"]?.jsonPrimitive?.contentOrNull
                }.getOrNull()
                val message = when {
                    it.code == 401 || it.code == 403 ->
                        "Server keeldus käsust (${it.code}). Kontrolli serveri APP_ORIGIN seadet " +
                            "ja X-Soojus-Request päist."
                    it.code == 404 ->
                        "Andmeid ei leitud (404). Kontrolli serveri URL-i ja versiooni."
                    it.code >= 500 ->
                        "Serveri viga (${it.code}). Proovi mõne aja pärast uuesti."
                    else -> serverMessage ?: "Server vastas koodiga ${it.code}."
                }
                throw ApiException(message)
            }
            if (text.isBlank()) throw ApiException("Server vastas tühja vastusega.")
            return json.decodeFromString(deserializer, text)
        }
    }

    suspend fun status(): StatusDto = get("/api/status", serializer<StatusDto>())

    suspend fun systems(): List<SystemDto> =
        get("/api/systems", kotlinx.serialization.builtins.ListSerializer(serializer<SystemDto>()))

    suspend fun points(deviceId: String): List<PointDto> =
        get(
            "/api/devices/${enc(deviceId)}/points",
            kotlinx.serialization.builtins.ListSerializer(serializer<PointDto>())
        )

    suspend fun airobot(): AirobotViewDto = get("/api/airobot", serializer<AirobotViewDto>())

    suspend fun energy(deviceId: String, days: Int = 30): EnergyReportDto =
        get("/api/energy?device=${enc(deviceId)}&days=$days", serializer<EnergyReportDto>())

    suspend fun luxtronik(): LuxViewDto = get("/api/luxtronik", serializer<LuxViewDto>())

    suspend fun circulation(): CirculationDto =
        get("/api/luxtronik/circulation", serializer<CirculationDto>())

    suspend fun weather(): WeatherViewDto = get("/api/weather", serializer<WeatherViewDto>())

    suspend fun notifications(systemId: String): NotificationsDto =
        get(
            "/api/systems/${enc(systemId)}/notifications?active=true",
            serializer<NotificationsDto>()
        )

    suspend fun ventilationControl(request: VentControlRequest): AirobotViewDto {
        val body = json.encodeToString(serializer<VentControlRequest>(), request)
        return post("/api/airobot/control", body, serializer<AirobotViewDto>())
    }
}
