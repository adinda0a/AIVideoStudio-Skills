package ai.aivideostudio.skills

/**
 * Contract between the skill engine state and the Android editor.
 *
 * The app implements this with Media3 Transformer, Compose state and the local
 * undo stack. The module does not assume any renderer is present.
 */
interface EditorBridge {
    /** The project currently shown in the editor. */
    fun currentProject(): Project?

    /**
     * Apply a project that the engine already verified and committed.
     * Must not fail silently: return false when the renderer rejects the plan.
     */
    suspend fun applyProject(project: Project): Boolean

    /** Show a preview of the project without committing it. */
    suspend fun preview(project: Project): Boolean

    /** Called before an AI change to keep manual work recoverable. */
    fun snapshotForLocalUndo(label: String)

    /** Restore the last manual snapshot. Returns false when there is none. */
    fun restoreLocalSnapshot(): Boolean
}

/**
 * Applies a project through a Media3 render plan.
 * A concrete implementation lives in the app module.
 */
interface Media3Renderer {
    suspend fun render(plan: RenderPlan): Boolean
    suspend fun stop()
}

data class EditorPolicy(
    /** Automatically ask the engine for approval when a destructive skill is requested. */
    val requireApprovalForDestructiveChanges: Boolean = true,
    /** Only apply a project when the execution succeeded and verifications passed. */
    val applyOnlyVerifiedProjects: Boolean = true
) {
    fun canApply(record: ExecutionRecord): Boolean =
        record.status == "success" && (!applyOnlyVerifiedProjects || record.verifications.all { it.passed })
}
