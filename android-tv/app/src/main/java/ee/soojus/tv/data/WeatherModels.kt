package ee.soojus.tv.data

import kotlinx.serialization.Serializable

/** Serveri /api/weather vastus (Open-Meteo normaliseeritud prognoos). */
@Serializable
data class WeatherViewDto(
    val location: WeatherPlaceDto? = null,
    val source: String? = null,
    val weather: WeatherDto? = null,
    val fetchedAt: Long? = null,
    val stale: Boolean = false,
    val error: String? = null
)

@Serializable
data class WeatherPlaceDto(
    val name: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val isDefault: Boolean? = null
)

@Serializable
data class WeatherDto(
    val time: String? = null,
    val temperature: Double? = null,
    val feelsLike: Double? = null,
    val humidity: Double? = null,
    val code: Int? = null,
    val cloud: Double? = null,
    val wind: Double? = null,
    val windDirection: Double? = null,
    val gust: Double? = null,
    val pressure: Double? = null,
    val visibility: Double? = null,
    val precipitation: Double? = null,
    val rain: Double? = null,
    val showers: Double? = null,
    val snowfall: Double? = null,
    val snowDepth: Double? = null,
    val isDay: Boolean? = null,
    val days: List<WeatherDayDto> = emptyList(),
    val hourly: List<WeatherHourDto> = emptyList()
)

@Serializable
data class WeatherDayDto(
    val date: String? = null,
    val code: Int? = null,
    val max: Double? = null,
    val min: Double? = null,
    val precipitation: Double? = null,
    val rainChance: Double? = null,
    val wind: Double? = null,
    val gust: Double? = null,
    val sunrise: String? = null,
    val sunset: String? = null,
    val uv: Double? = null
)

@Serializable
data class WeatherHourDto(
    val time: String? = null,
    val temperature: Double? = null,
    val code: Int? = null,
    val rainChance: Double? = null,
    val precipitation: Double? = null,
    val wind: Double? = null,
    val isDay: Boolean? = null
)
