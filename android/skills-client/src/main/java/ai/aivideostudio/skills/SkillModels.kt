package ai.aivideostudio.skills

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/**
 * JSON models shared with the engine (src/timeline/model.ts and
 * src/core/types.ts). All time values are seconds.
 */
@Serializable
data class Project(
    val schemaVersion: Int = 1,
    val id: String,
    val name: String,
    val createdAt: String = "",
    val updatedAt: String = "",
    val revision: Int,
    val settings: ProjectSettings,
    val assets: List<MediaAsset> = emptyList(),
    val tracks: List<Track> = emptyList(),
    val subtitles: SubtitleTrack = SubtitleTrack(),
    val beats: List<BeatMarker> = emptyList(),
    val appliedPresets: List<String> = emptyList()
) {
    fun videoClips(): List<Clip> = tracks.filter { it.kind != "audio" }.flatMap { it.clips }
}

@Serializable
data class ProjectSettings(
    val width: Int,
    val height: Int,
    val fps: Int,
    val aspectRatio: String,
    val colorSpace: String = "sdr"
)

@Serializable
data class MediaAsset(
    val id: String,
    val uri: String,
    val kind: String,
    val duration: Double,
    val width: Int? = null,
    val height: Int? = null,
    val hasAudio: Boolean? = null,
    val label: String? = null
)

@Serializable
data class Track(
    val id: String,
    val name: String,
    val kind: String,
    val locked: Boolean = false,
    val muted: Boolean = false,
    val clips: List<Clip> = emptyList()
)

@Serializable
data class Clip(
    val id: String,
    val name: String,
    val assetId: String,
    val start: Double,
    val duration: Double,
    val inPoint: Double = 0.0,
    val speed: Double = 1.0,
    val reversed: Boolean = false,
    val preservePitch: Boolean = true,
    val volume: Double = 1.0,
    val muted: Boolean = false,
    val opacity: Double = 1.0,
    val transform: ClipTransform = ClipTransform(),
    val color: ColorAdjustments = ColorAdjustments(),
    val effects: List<EffectInstance> = emptyList(),
    val transitionIn: TransitionSpec? = null,
    val transitionOut: TransitionSpec? = null,
    val keyframes: List<Keyframe> = emptyList(),
    val mask: MaskSpec? = null,
    val tracking: MotionTracking? = null
) {
    /** End of the used source range. */
    val sourceOut: Double get() = inPoint + duration * speed
}

@Serializable
data class ClipTransform(
    val positionX: Double = 0.0,
    val positionY: Double = 0.0,
    val scaleX: Double = 1.0,
    val scaleY: Double = 1.0,
    val rotation: Double = 0.0,
    val flipH: Boolean = false,
    val flipV: Boolean = false,
    val crop: CropRect = CropRect()
)

@Serializable
data class CropRect(
    val top: Double = 0.0,
    val right: Double = 0.0,
    val bottom: Double = 0.0,
    val left: Double = 0.0
)

@Serializable
data class ColorAdjustments(
    val brightness: Double = 0.0,
    val contrast: Double = 0.0,
    val saturation: Double = 0.0,
    val temperature: Double = 0.0,
    val exposure: Double = 0.0,
    val gamma: Double = 1.0
)

@Serializable
data class EffectInstance(
    val id: String,
    val type: String,
    val params: JsonObject = JsonObject(emptyMap()),
    val enabled: Boolean = true
)

@Serializable
data class TransitionSpec(
    val type: String,
    val duration: Double,
    val easing: String = "ease-in-out"
)

@Serializable
data class Keyframe(
    val time: Double,
    val property: String,
    val value: Double,
    val easing: String = "ease-in-out"
)

@Serializable
data class MaskSpec(
    val type: String,
    val feather: Double = 0.1,
    val inverted: Boolean = false,
    val bounds: MaskBounds = MaskBounds()
)

@Serializable
data class MaskBounds(
    val x: Double = 0.1,
    val y: Double = 0.1,
    val width: Double = 0.8,
    val height: Double = 0.8
)

@Serializable
data class MotionTracking(
    val targetLabel: String,
    val points: List<MotionTrackPoint>,
    val smoothing: Double = 0.5
)

@Serializable
data class MotionTrackPoint(
    val time: Double,
    val x: Double,
    val y: Double,
    val scale: Double = 1.0
)

@Serializable
data class SubtitleTrack(
    val language: String = "id",
    val cues: List<SubtitleCue> = emptyList()
)

@Serializable
data class SubtitleCue(
    val id: String,
    val start: Double,
    val end: Double,
    val text: String,
    val language: String = "id",
    val style: SubtitleStyle = SubtitleStyle()
)

@Serializable
data class SubtitleStyle(
    val fontFamily: String = "sans-serif",
    val fontSize: Int = 24,
    val color: String = "#FFFFFF",
    val background: String = "#00000099",
    val position: String = "bottom",
    val animation: TextAnimation? = null
)

@Serializable
data class TextAnimation(
    val type: String,
    val duration: Double,
    val direction: String? = null
)

@Serializable
data class BeatMarker(val time: Double, val strength: Double = 1.0)

// ---- Engine responses -------------------------------------------------------

@Serializable
data class ExecutionVerification(
    val description: String,
    val passed: Boolean,
    val detail: String? = null
)

@Serializable
data class SkillErrorBody(
    val code: String,
    val message: String,
    val details: JsonObject? = null
)

@Serializable
data class ExecutionArtifact(
    val kind: String,
    val name: String,
    val path: String? = null,
    val mimeType: String? = null,
    val content: String? = null
)

@Serializable
data class ExecutionRecord(
    val executionId: String,
    val skillId: String,
    val skillVersion: String = "",
    val status: String,
    val summary: String,
    val durationMs: Long = 0,
    val projectRevisionBefore: Int = 0,
    val projectRevisionAfter: Int = 0,
    val verifications: List<ExecutionVerification> = emptyList(),
    val warnings: List<String> = emptyList(),
    val artifacts: List<ExecutionArtifact> = emptyList(),
    val data: JsonObject? = null,
    val error: SkillErrorBody? = null
)

/** Response of POST /api/command. */
@Serializable
data class CommandOutcome(
    val ok: Boolean = false,
    val status: String,
    val message: String = "",
    val utterance: String = "",
    val skillId: String? = null,
    val intentId: String? = null,
    val confidence: Double? = null,
    val question: String? = null,
    val options: List<String> = emptyList(),
    val suggestions: List<SkillSuggestion> = emptyList(),
    val record: ExecutionRecord? = null
) {
    val needsApproval: Boolean get() = status == "approval_required"
    val needsClarification: Boolean get() = status == "clarify"
}

@Serializable
data class SkillSuggestion(val skillId: String, val name: String)

@Serializable
data class SkillManifest(
    val id: String,
    val name: String,
    val version: String,
    val description: String,
    val category: String,
    val permissions: List<String> = emptyList(),
    val parameters: JsonObject = JsonObject(emptyMap()),
    val instructions: String = "",
    val requiresApproval: Boolean = false
)

@Serializable
data class HealthInfo(
    val ok: Boolean = false,
    val status: String = "",
    val skills: Int = 0,
    val permissions: List<String> = emptyList(),
    @SerialName("hostCapabilities") val hostCapabilities: List<String> = emptyList()
)

@Serializable
data class ProjectResponse(val ok: Boolean = false, val project: Project? = null)

@Serializable
data class SkillDetail(val manifest: SkillManifest, val versions: List<String> = emptyList(), val ready: Boolean = false)
