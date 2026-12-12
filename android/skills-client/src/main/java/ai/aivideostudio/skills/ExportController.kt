package ai.aivideostudio.skills

import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Export flow for a verified project.
 *
 * State: idle -> rendering -> done or failed. A render is only reported as
 * done when the output file exists and is not empty.
 */
class ExportController(
    private val renderer: Media3Renderer,
    private val outputDir: File
) {

    data class ExportState(
        val running: Boolean = false,
        val outputPath: String? = null,
        val unsupportedFeatures: List<String> = emptyList(),
        val error: String? = null
    )

    private val _state = MutableStateFlow(ExportState())
    val state: StateFlow<ExportState> = _state.asStateFlow()

    suspend fun export(project: Project): Boolean {
        if (_state.value.running) return false
        val plan = RenderPlanBuilder.build(project)
        if (plan.clips.isEmpty()) {
            _state.value = ExportState(error = "The project has no clips to render.")
            return false
        }
        _state.value = ExportState(
            running = true,
            unsupportedFeatures = unsupported(plan)
        )
        val ok = try {
            renderer.render(plan)
        } catch (error: Exception) {
            _state.value = _state.value.copy(running = false, error = error.message ?: "Render failed.")
            return false
        }
        val newest = outputDir.listFiles()
            ?.filter { it.isFile && it.extension == "mp4" }
            ?.maxByOrNull { it.lastModified() }
        val valid = ok && newest != null && newest.length() > 0
        _state.value = _state.value.copy(
            running = false,
            outputPath = newest?.absolutePath,
            error = if (valid) null else "The renderer did not produce a valid file."
        )
        return valid
    }

    suspend fun cancel() {
        renderer.stop()
        _state.value = _state.value.copy(running = false, error = "Export cancelled.")
    }

    /**
     * Features the current renderer cannot apply. The UI must show this list
     * before the user exports, so nothing is silently dropped.
     */
    private fun unsupported(plan: RenderPlan): List<String> =
        (renderer as? PlanCapabilityReporter)?.unsupported(plan).orEmpty()
}

/** A renderer reports what it cannot apply instead of dropping it silently. */
interface PlanCapabilityReporter {
    fun unsupported(plan: RenderPlan): List<String>
}
