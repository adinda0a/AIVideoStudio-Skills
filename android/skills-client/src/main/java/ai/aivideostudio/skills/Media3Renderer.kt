package ai.aivideostudio.skills

import android.content.Context
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.effect.RgbAdjustment
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import java.io.File
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Media3 Transformer renderer for a verified [RenderPlan].
 *
 * Targets androidx.media3 1.5.1 (see build.gradle.kts). The module is not
 * compiled in this repository; compile it in the app and test on a device.
 *
 * What is implemented here:
 *  - one EditedMediaItem per clip with source clipping,
 *  - a Composition from the plan clips,
 *  - simple color adjustment effects,
 *  - export to an MP4 file with a coroutine-friendly listener.
 *
 * What the app must still provide:
 *  - speed, reverse and keyframe animation (audio/video processors),
 *  - advanced effects and transitions (GL shaders),
 *  - subtitle overlay and audio mixing.
 * Those gaps are listed in [unsupportedFeatures] so the UI can warn the user.
 */
class Media3TransformerRenderer(
    private val context: Context,
    private val outputDir: File
) : Media3Renderer, PlanCapabilityReporter {

    @Volatile
    private var transformer: Transformer? = null

    override suspend fun render(plan: RenderPlan): Boolean {
        if (plan.clips.isEmpty()) return false
        outputDir.mkdirs()
        val output = File(outputDir, "render-${System.currentTimeMillis()}.mp4")
        val items = plan.clips.map { clip -> editedItem(clip) }
        val composition = Composition.Builder(EditedMediaItemSequence(items)).build()

        return suspendCancellableCoroutine { continuation ->
            val listener = object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    transformer = null
                    if (continuation.isActive) continuation.resume(output.exists() && output.length() > 0)
                }

                override fun onError(
                    composition: Composition,
                    exportResult: ExportResult,
                    exportException: ExportException
                ) {
                    transformer = null
                    if (continuation.isActive) continuation.resume(false)
                }
            }
            val instance = Transformer.Builder(context).addListener(listener).build()
            transformer = instance
            instance.start(composition, output.absolutePath)
            continuation.invokeOnCancellation {
                instance.cancel()
                transformer = null
            }
        }
    }

    override suspend fun stop() {
        transformer?.cancel()
        transformer = null
    }

    private fun editedItem(clip: RenderClip): EditedMediaItem {
        val mediaItem = MediaItem.Builder()
            .setUri(clip.uri)
            .setClippingConfiguration(
                MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionUs((clip.sourceIn * 1_000_000).toLong())
                    .setEndPositionUs((clip.sourceOut * 1_000_000).toLong())
                    .build()
            )
            .build()
        return EditedMediaItem.Builder(mediaItem)
            .setEffects(Effects(emptyList<androidx.media3.common.audio.AudioProcessor>(), buildEffects(clip)))
            .setRemoveAudio(clip.muted)
            .build()
    }

    /**
     * Only color is mapped here. The values are approximations, not a color
     * managed grade. Effects that need a shader stay in [unsupportedFeatures].
     */
    private fun buildEffects(clip: RenderClip): List<Effect> {
        val color = clip.color
        if (color.brightness == 0.0 && color.contrast == 0.0 && color.saturation == 0.0) {
            return emptyList()
        }
        val brightness = (1.0 + color.brightness * 0.5).coerceIn(0.1, 2.0).toFloat()
        val contrast = (1.0 + color.contrast * 0.5).coerceIn(0.1, 2.0).toFloat()
        val saturation = (1.0 + color.saturation).coerceIn(0.0, 2.0).toFloat()
        return listOf(
            RgbAdjustment.Builder()
                .setRedScale(brightness * contrast)
                .setGreenScale(brightness * contrast * saturation)
                .setBlueScale(brightness * contrast)
                .build()
        )
    }

    override fun unsupported(plan: RenderPlan): List<String> = unsupportedFeatures(plan)

    companion object {
        /** Plan features this renderer does not implement yet. */
        fun unsupportedFeatures(plan: RenderPlan): List<String> {
            val gaps = mutableSetOf<String>()
            for (clip in plan.clips) {
                if (clip.speed != 1.0) gaps += "speed"
                if (clip.reversed) gaps += "reverse"
                if (clip.keyframes.isNotEmpty()) gaps += "keyframes"
                if (clip.transitionIn != null || clip.transitionOut != null) gaps += "transition"
                if (clip.mask != null) gaps += "mask"
                if (clip.trackingPoints.isNotEmpty()) gaps += "motion-tracking"
                val advanced = clip.effects.map { it.type }.filter { it in RenderPlanBuilder.SUPPORTED_EFFECTS }
                if (advanced.isNotEmpty()) gaps += advanced
            }
            if (plan.subtitleCues.isNotEmpty()) gaps += "subtitle-overlay"
            return gaps.toList().sorted()
        }
    }
}
