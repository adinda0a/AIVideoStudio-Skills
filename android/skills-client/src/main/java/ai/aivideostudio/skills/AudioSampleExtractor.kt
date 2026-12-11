package ai.aivideostudio.skills

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Decodes audio to mono PCM.
 *
 * Implement this in the app with MediaExtractor + MediaCodec (or Media3
 * Transformer). The engine cannot read media files, so beat detection needs
 * real samples from the device.
 */
interface AudioSampleExtractor {
    /**
     * @param uri content:// or file:// uri of the media
     * @param sampleRate target rate, e.g. 44100
     * @param maxSeconds limit the decode to keep memory bounded
     * @return mono samples in -1..1, or null when the media has no audio
     */
    suspend fun extractMonoPcm(uri: String, sampleRate: Int = 44_100, maxSeconds: Double = 60.0): FloatArray?
}

/**
 * Calls audio.beat_detect with the samples from [AudioSampleExtractor] and
 * stores the beat markers on the project.
 */
class BeatSyncCoordinator(
    private val client: SkillsClient,
    private val extractor: AudioSampleExtractor
) {
    /**
     * @return the execution record, or null when the media has no audio.
     */
    suspend fun detectBeats(mediaUri: String, sampleRate: Int = 44_100): ExecutionRecord? {
        val samples = extractor.extractMonoPcm(mediaUri, sampleRate) ?: return null
        if (samples.isEmpty()) return null
        val params = buildJsonObject {
            put("sampleRate", sampleRate)
            put("samples", JsonArray(samples.map { JsonPrimitive(it) }))
        }
        return client.executeSkill("audio.beat_detect", params)
    }

    /** After detection, align existing cuts to the nearest beat. */
    suspend fun syncCuts(maxShift: Double = 0.35): ExecutionRecord =
        client.executeSkill("audio.beat_sync", buildJsonObject { put("maxShift", maxShift) })
}

/**
 * Splits a long recording into windows so a 30 minute file does not create a
 * huge JSON body. Beat detection runs per window on the host.
 */
fun chunkPcm(samples: FloatArray, windowSeconds: Double, sampleRate: Int): List<FloatArray> {
    if (windowSeconds <= 0) return listOf(samples)
    val window = (windowSeconds * sampleRate).toInt().coerceAtLeast(1)
    return samples.asList().chunked(window).map { it.toFloatArray() }
}
