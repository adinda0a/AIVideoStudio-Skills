package ai.aivideostudio.skills

import kotlinx.serialization.json.JsonObject

/**
 * Render plan derived from a verified project.
 *
 * This is pure data. The app turns each [RenderClip] into:
 *  - Media3 `EditedMediaItem` with clipping (sourceIn, sourceOut),
 *  - `Composition` sequence with transitions,
 *  - effects from [RenderClip.effects] and [RenderClip.color],
 *  - audio volume, fades and processors.
 */
data class RenderPlan(
    val width: Int,
    val height: Int,
    val fps: Int,
    val duration: Double,
    val clips: List<RenderClip>,
    val subtitleCues: List<SubtitleCue>,
    val beats: List<BeatMarker>
)

data class RenderClip(
    val clipId: String,
    val uri: String,
    val kind: String,
    val timelineStart: Double,
    val timelineEnd: Double,
    val sourceIn: Double,
    val sourceOut: Double,
    val speed: Double,
    val reversed: Boolean,
    val volume: Double,
    val muted: Boolean,
    val opacity: Double,
    val color: ColorAdjustments,
    val effects: List<EffectInstance>,
    val transitionIn: TransitionSpec?,
    val transitionOut: TransitionSpec?,
    val keyframes: List<Keyframe>,
    val mask: MaskSpec?,
    val trackingPoints: List<MotionTrackPoint>
)

object RenderPlanBuilder {
    /** Build a plan from a verified project. Missing assets are skipped, not invented. */
    fun build(project: Project): RenderPlan {
        val assets = project.assets.associateBy { it.id }
        val clips = project.tracks
            .filter { !it.muted }
            .flatMap { track ->
                track.clips.mapNotNull { clip ->
                    val asset = assets[clip.assetId] ?: return@mapNotNull null
                    RenderClip(
                        clipId = clip.id,
                        uri = asset.uri,
                        kind = asset.kind,
                        timelineStart = clip.start,
                        timelineEnd = clip.start + clip.duration,
                        sourceIn = clip.inPoint,
                        sourceOut = clip.sourceOut,
                        speed = clip.speed,
                        reversed = clip.reversed,
                        volume = if (track.kind == "audio" || asset.kind == "video") clip.volume else 0.0,
                        muted = clip.muted || track.muted,
                        opacity = clip.opacity,
                        color = clip.color,
                        effects = clip.effects.filter { it.enabled },
                        transitionIn = clip.transitionIn,
                        transitionOut = clip.transitionOut,
                        keyframes = clip.keyframes,
                        mask = clip.mask,
                        trackingPoints = clip.tracking?.points ?: emptyList()
                    )
                }
            }
            .sortedBy { it.timelineStart }

        val duration = clips.maxOfOrNull { it.timelineEnd } ?: 0.0
        return RenderPlan(
            width = project.settings.width,
            height = project.settings.height,
            fps = project.settings.fps,
            duration = duration,
            clips = clips,
            subtitleCues = project.subtitles.cues,
            beats = project.beats
        )
    }

    /** Effect names this module knows how to describe to a renderer. */
    val SUPPORTED_EFFECTS: Set<String> = setOf(
        "vignette",
        "film-grain",
        "glitch",
        "vhs",
        "glow",
        "light-leak",
        "shake",
        "letterbox",
        "chromatic-aberration",
        "gaussian-blur",
        "unsharp-mask",
        "safe-area",
        "background-removal",
        "object-removal",
        "ai-enhance"
    )

    /** Effects in the plan that the renderer must implement. */
    fun requiredEffects(plan: RenderPlan): Set<String> =
        plan.clips.flatMap { clip -> clip.effects.map(EffectInstance::type) }.toSet()

    fun effectParams(effect: EffectInstance): JsonObject = effect.params
}
