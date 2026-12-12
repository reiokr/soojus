package ee.soojus.tv.ui.screens

import android.media.MediaPlayer
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import ee.soojus.tv.R
import ee.soojus.tv.ui.theme.SoojusHeat
import ee.soojus.tv.ui.theme.SoojusMuted
import ee.soojus.tv.ui.theme.SoojusTeal
import kotlin.math.abs
import kotlin.math.sin
import kotlin.random.Random

private data class Flake(
    val x: Float,
    val y: Float,
    val speed: Float,
    val radius: Float,
    val phase: Float,
    val drift: Float
)

private val skyTop = Color(0xFF06121C)
private val skyBottom = Color(0xFF0E2A33)
private val treeDark = Color(0xFF0F3A2C)
private val treeMid = Color(0xFF14523A)
private val treeLight = Color(0xFF1B6B49)
private val snowWhite = Color(0xFFEFF7F7)

/**
 * Jõuluüllatus: kuusk, langev lumi, muusika ja väike menüü.
 * Avaneb 23.–26.12 (vt [ee.soojus.tv.Christmas]) või käsitsi testkäivitusega.
 */
@Composable
fun ChristmasScreen(
    onDismiss: () -> Unit,
    onOpenGo3: () -> Unit,
    musicEnabled: Boolean = true,
    onMusicChange: (Boolean) -> Unit = {}
) {
    val context = LocalContext.current
    var muted by remember { mutableStateOf(!musicEnabled) }
    val player = remember { mutableStateOf<MediaPlayer?>(null) }
    val lifecycleOwner = LocalLifecycleOwner.current
    var seconds by remember { mutableFloatStateOf(0f) }
    val firstButton = remember { FocusRequester() }

    val flakes = remember {
        val rnd = Random(2412)
        List(150) {
            Flake(
                x = rnd.nextFloat(),
                y = rnd.nextFloat(),
                speed = 0.012f + rnd.nextFloat() * 0.030f,
                radius = 1.3f + rnd.nextFloat() * 2.6f,
                phase = rnd.nextFloat() * 6.28f,
                drift = 0.004f + rnd.nextFloat() * 0.010f
            )
        }
    }

    // Muusika: kohalik, autoriõigusteta lugu (scripts/make-music.py -> res/raw/joulud.mp3)
    DisposableEffect(Unit) {
        val mp = runCatching { MediaPlayer.create(context, R.raw.joulud) }.getOrNull()
        mp?.isLooping = true
        mp?.setVolume(0.28f, 0.28f)
        player.value = mp
        onDispose {
            runCatching { mp?.stop() }
            runCatching { mp?.release() }
            player.value = null
        }
    }

    // Mängib ainult siis, kui rakendus on ees ja muusika pole välja lülitatud.
    DisposableEffect(lifecycleOwner, muted) {
        fun play() {
            val mp = player.value ?: return
            runCatching { if (!mp.isPlaying) mp.start() }
        }
        fun pause() {
            val mp = player.value ?: return
            runCatching { if (mp.isPlaying) mp.pause() }
        }

        if (muted) pause() else play()

        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> if (!muted) play()
                Lifecycle.Event.ON_STOP, Lifecycle.Event.ON_PAUSE -> pause()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            pause()
        }
    }

    LaunchedEffect(Unit) {
        val start = withFrameMillis { it }
        while (true) {
            withFrameMillis { now -> seconds = (now - start) / 1000f }
        }
    }

    LaunchedEffect(Unit) {
        kotlinx.coroutines.delay(80)
        runCatching { firstButton.requestFocus() }
    }

    BackHandler { onDismiss() }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(skyTop, skyBottom)))
    ) {
        // Taevas: kuu, tähed, lumi — joonistame kogu ekraani ulatuses
        Canvas(modifier = Modifier.fillMaxSize()) {
            drawBackground(seconds, flakes)
        }

        Row(modifier = Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxHeight()
                    .fillMaxWidth(0.42f)
                    .padding(start = 72.dp, top = 96.dp, bottom = 72.dp),
                verticalArrangement = Arrangement.Center
            ) {
                Text(
                    "Häid jõule!",
                    style = MaterialTheme.typography.displayLarge,
                    color = snowWhite,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    "Rahulikku pühadeaega ja sooja kodu.",
                    style = MaterialTheme.typography.titleLarge,
                    color = SoojusMuted
                )
                Spacer(Modifier.height(36.dp))

                FestiveButton(
                    text = "Jätka",
                    primary = true,
                    onClick = onDismiss,
                    modifier = Modifier.width(340.dp).focusRequester(firstButton)
                )
                Spacer(Modifier.height(12.dp))
                FestiveButton(
                    text = if (muted) "Muusika sisse" else "Muusika välja",
                    primary = false,
                    onClick = {
                        muted = !muted
                        onMusicChange(!muted)
                    },
                    modifier = Modifier.width(340.dp)
                )
                Spacer(Modifier.height(12.dp))
                FestiveButton(
                    text = "Ava Go3",
                    primary = false,
                    onClick = onOpenGo3,
                    modifier = Modifier.width(340.dp)
                )
                Spacer(Modifier.height(40.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "soojus.",
                        style = MaterialTheme.typography.headlineMedium,
                        color = SoojusTeal,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        "kodu juhtimiskeskus",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SoojusMuted
                    )
                }
            }

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
                contentAlignment = Alignment.Center
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    drawTree(seconds)
                }
            }
        }
    }
}

private fun DrawScope.drawBackground(t: Float, flakes: List<Flake>) {
    // Tähed
    val starRnd = Random(7)
    repeat(70) {
        val x = starRnd.nextFloat() * size.width
        val y = starRnd.nextFloat() * size.height * 0.55f
        val twinkle = 0.35f + 0.65f * abs(sin(t * 0.6f + starRnd.nextFloat() * 6.28f))
        drawCircle(
            color = snowWhite.copy(alpha = 0.18f + 0.22f * twinkle),
            radius = 1.2f + starRnd.nextFloat() * 1.6f,
            center = Offset(x, y)
        )
    }

    // Kuu (pehme halo + ketas)
    val moon = Offset(size.width * 0.86f, size.height * 0.15f)
    drawCircle(
        brush = Brush.radialGradient(
            colors = listOf(snowWhite.copy(alpha = 0.14f), Color.Transparent),
            center = moon,
            radius = 210f
        ),
        radius = 210f,
        center = moon
    )
    drawCircle(color = snowWhite.copy(alpha = 0.92f), radius = 58f, center = moon)
    drawCircle(color = Color(0x22000000), radius = 58f, center = moon.copy(x = moon.x - 14f, y = moon.y + 10f))

    // Lumine maapind
    drawOval(
        brush = Brush.radialGradient(
            colors = listOf(snowWhite.copy(alpha = 0.16f), Color.Transparent),
            center = Offset(size.width * 0.62f, size.height * 0.95f),
            radius = size.width * 0.45f
        ),
        topLeft = Offset(size.width * 0.1f, size.height * 0.80f),
        size = Size(size.width * 0.9f, size.height * 0.3f)
    )

    // Lumi
    flakes.forEach { f ->
        val y = ((f.y + f.speed * t) % 1f) * size.height
        val x = (f.x + sin(t * 0.5f + f.phase) * f.drift) * size.width
        drawCircle(
            color = snowWhite.copy(alpha = 0.55f + 0.25f * abs(sin(t + f.phase))),
            radius = f.radius,
            center = Offset(x, y)
        )
    }
}

private fun DrawScope.drawTree(t: Float) {
    val cx = size.width * 0.5f
    val h = size.height * 0.62f
    val baseY = size.height * 0.90f
    val topY = baseY - h

    // Tüvi
    val trunkW = h * 0.070f
    drawRoundRect(
        color = Color(0xFF3E2718),
        topLeft = Offset(cx - trunkW / 2, baseY - h * 0.16f),
        size = Size(trunkW, h * 0.18f),
        cornerRadius = androidx.compose.ui.geometry.CornerRadius(5f)
    )

    // Kolm okkakihiti (alt üles joonistatuna)
    val layers = listOf(
        Triple(0.44f, 0.56f, 0.42f to treeDark),
        Triple(0.22f, 0.46f, 0.31f to treeMid),
        Triple(0.02f, 0.38f, 0.20f to treeLight)
    )
    layers.forEach { (topF, heightF, rest) ->
        val (halfW, color) = rest
        val top = topY + h * topF
        val bottom = topY + h * (topF + heightF)
        val path = Path().apply {
            moveTo(cx, top)
            lineTo(cx - h * halfW, bottom)
            lineTo(cx + h * halfW, bottom)
            close()
        }
        drawPath(path, color)
        // Õrn lumeäär ja serv
        drawPath(path, snowWhite.copy(alpha = 0.10f), style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2f))
        drawPath(
            Path().apply {
                moveTo(cx - h * halfW * 0.55f, bottom - h * 0.012f)
                lineTo(cx + h * halfW * 0.55f, bottom - h * 0.012f)
                lineTo(cx + h * halfW * 0.32f, bottom - h * 0.05f)
                lineTo(cx - h * halfW * 0.32f, bottom - h * 0.05f)
                close()
            },
            snowWhite.copy(alpha = 0.18f)
        )
    }

    // Ehted
    val ornaments = listOf(
        Triple(0.16f, -0.09f, SoojusHeat),
        Triple(0.24f, 0.10f, SoojusTeal),
        Triple(0.32f, -0.14f, Color(0xFFFFE08A)),
        Triple(0.40f, 0.15f, SoojusHeat),
        Triple(0.47f, -0.04f, Color(0xFFB7E0FF)),
        Triple(0.55f, 0.19f, SoojusTeal),
        Triple(0.62f, -0.12f, SoojusHeat),
        Triple(0.69f, 0.07f, Color(0xFFFFE08A)),
        Triple(0.76f, -0.18f, Color(0xFFB7E0FF)),
        Triple(0.83f, 0.13f, SoojusTeal),
        Triple(0.90f, -0.06f, SoojusHeat)
    )
    ornaments.forEachIndexed { i, (depth, offsetX, color) ->
        val y = topY + h * depth
        val x = cx + h * offsetX
        val pulse = 0.55f + 0.45f * abs(sin(t * 1.6f + i * 0.9f))
        drawCircle(color = color.copy(alpha = 0.22f * pulse), radius = 24f, center = Offset(x, y))
        drawCircle(color = color.copy(alpha = 0.95f), radius = 8.5f, center = Offset(x, y))
    }

    // Täht latv
    val starY = topY + h * 0.01f
    drawCircle(
        brush = Brush.radialGradient(
            colors = listOf(Color(0xFFFFE08A).copy(alpha = 0.35f), Color.Transparent),
            center = Offset(cx, starY),
            radius = 95f
        ),
        radius = 95f,
        center = Offset(cx, starY)
    )
    val r = 26f * (1f + 0.06f * sin(t * 2.2f))
    val star = Path().apply {
        moveTo(cx, starY - r)
        lineTo(cx + r * 0.26f, starY - r * 0.26f)
        lineTo(cx + r, starY)
        lineTo(cx + r * 0.26f, starY + r * 0.26f)
        lineTo(cx, starY + r)
        lineTo(cx - r * 0.26f, starY + r * 0.26f)
        lineTo(cx - r, starY)
        lineTo(cx - r * 0.26f, starY - r * 0.26f)
        close()
    }
    drawPath(star, Color(0xFFFFE08A))
}

@Composable
private fun FestiveButton(
    text: String,
    primary: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    var focused by remember { mutableStateOf(false) }
    Button(
        onClick = onClick,
        modifier = modifier
            .onFocusChanged { focused = it.isFocused }
            .border(
                width = if (focused) 3.dp else 1.dp,
                color = if (focused) snowWhite else snowWhite.copy(alpha = 0.12f),
                shape = RoundedCornerShape(14.dp)
            ),
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (primary) SoojusTeal else Color(0xFF17343C),
            contentColor = if (primary) Color(0xFF003027) else snowWhite
        ),
        contentPadding = PaddingValues(horizontal = 22.dp, vertical = 16.dp)
    ) {
        Text(text, style = MaterialTheme.typography.titleMedium)
    }
}
