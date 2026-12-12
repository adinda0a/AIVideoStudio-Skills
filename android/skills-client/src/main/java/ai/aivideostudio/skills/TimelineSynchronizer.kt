package ai.aivideostudio.skills

/**
 * Keeps the engine project and the local editor state in sync.
 *
 * The engine is the source of truth for a verified edit. The local editor may
 * still have manual changes at a higher revision. In that case the
 * synchronizer refuses to overwrite and returns [SyncResult.Conflict] so the
 * UI can ask the user.
 */
class TimelineSynchronizer(
    private val editor: EditorBridge,
    private val repository: ProjectRepository? = null
) {

    sealed interface SyncResult {
        data class Applied(val project: Project, val previousRevision: Int) : SyncResult
        data class Conflict(val localRevision: Int, val remoteRevision: Int) : SyncResult
        data class Rejected(val reason: String) : SyncResult
    }

    /**
     * Apply a project that the engine verified.
     * @param record the execution record for the change.
     */
    suspend fun applyVerified(project: Project, record: ExecutionRecord): SyncResult {
        if (!EditorPolicy().canApply(record)) {
            return SyncResult.Rejected("Execution ${record.executionId} is not verified (${record.status}).")
        }
        val local = editor.currentProject()
        if (local != null && local.revision > project.revision) {
            return SyncResult.Conflict(local.revision, project.revision)
        }
        val previous = local?.revision ?: 0
        editor.snapshotForLocalUndo(record.skillId)
        val applied = editor.applyProject(project)
        if (!applied) {
            editor.restoreLocalSnapshot()
            return SyncResult.Rejected("The renderer rejected the project.")
        }
        repository?.autosave(project)
        return SyncResult.Applied(project, previous)
    }

    /** Push the local project to the engine after a manual edit. */
    suspend fun pushLocal(project: Project): Boolean {
        val local = editor.currentProject() ?: return false
        if (local.id != project.id) return false
        repository?.autosave(project)
        return true
    }

    /** Preview the project without committing it. */
    suspend fun preview(project: Project): Boolean {
        if (!editor.preview(project)) return false
        return true
    }

    /** Local undo of the last applied engine change. */
    fun undoLocal(): Boolean = editor.restoreLocalSnapshot()
}

/** Small diff used by the UI to show what an AI change did. */
data class TimelineDiff(
    val clipsAdded: Int,
    val clipsRemoved: Int,
    val clipsChanged: Int,
    val revisionFrom: Int,
    val revisionTo: Int
) {
    val isEmpty: Boolean get() = clipsAdded == 0 && clipsRemoved == 0 && clipsChanged == 0
}

fun diffProjects(before: Project?, after: Project): TimelineDiff {
    val beforeClips = before?.tracks.orEmpty().flatMap { it.clips }.associateBy { it.id }
    val afterClips = after.tracks.flatMap { it.clips }.associateBy { it.id }
    val added = afterClips.keys.count { it !in beforeClips }
    val removed = beforeClips.keys.count { it !in afterClips }
    val changed = afterClips.entries.count { (id, clip) ->
        val old = beforeClips[id] ?: return@count false
        old != clip
    }
    return TimelineDiff(
        clipsAdded = added,
        clipsRemoved = removed,
        clipsChanged = changed,
        revisionFrom = before?.revision ?: 0,
        revisionTo = after.revision
    )
}
