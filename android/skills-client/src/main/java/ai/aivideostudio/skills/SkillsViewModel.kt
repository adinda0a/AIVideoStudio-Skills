package ai.aivideostudio.skills

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class SkillsUiState(
    val loading: Boolean = false,
    val project: Project? = null,
    val messages: List<ChatMessage> = emptyList(),
    val pendingApproval: PendingApproval? = null,
    val question: String? = null,
    val questionOptions: List<String> = emptyList(),
    val selectedClipIds: List<String> = emptyList(),
    val error: String? = null,
    val online: Boolean = false
)

data class ChatMessage(
    val text: String,
    val role: Role,
    val status: String? = null,
    val verifications: List<String> = emptyList()
) {
    enum class Role { USER, ASSISTANT, ERROR }
}

data class PendingApproval(val text: String, val skillId: String, val message: String)

/**
 * Compose state holder.
 *
 * Flow: user text -> /api/command -> response -> if executed apply the project
 * through EditorBridge, autosave, and show the verification list.
 */
class SkillsViewModel(
    private val client: SkillsClient,
    private val editor: EditorBridge,
    private val repository: ProjectRepository?,
    private val policy: EditorPolicy = EditorPolicy()
) : ViewModel() {

    private val _state = MutableStateFlow(SkillsUiState())
    val state: StateFlow<SkillsUiState> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val health = client.health()
                val project = client.project()
                _state.update {
                    it.copy(
                        loading = false,
                        online = health.ok,
                        project = project ?: editor.currentProject()
                    )
                }
            } catch (error: SkillsException) {
                _state.update {
                    it.copy(loading = false, online = false, error = "Engine tidak terhubung: ${error.message}")
                }
            }
        }
    }

    fun selectClips(clipIds: List<String>) {
        _state.update { it.copy(selectedClipIds = clipIds) }
        viewModelScope.launch {
            runCatching { client.select(clipIds) }
        }
    }

    fun sendCommand(text: String, approved: Boolean = false) {
        viewModelScope.launch {
            _state.update {
                it.copy(
                    loading = true,
                    error = null,
                    messages = it.messages + ChatMessage(text, ChatMessage.Role.USER)
                )
            }
            try {
                val outcome = client.command(
                    text = text,
                    approved = approved,
                    clipIds = _state.value.selectedClipIds
                )
                handleOutcome(outcome)
            } catch (error: SkillsException) {
                _state.update {
                    it.copy(
                        loading = false,
                        error = error.message,
                        messages = it.messages + ChatMessage(error.message, ChatMessage.Role.ERROR, error.code)
                    )
                }
            }
        }
    }

    fun approvePending() {
        val pending = _state.value.pendingApproval ?: return
        _state.update { it.copy(pendingApproval = null) }
        sendCommand(pending.text, approved = true)
    }

    fun dismissPending() {
        _state.update { it.copy(pendingApproval = null) }
    }

    fun undo() = sendCommand("undo")
    fun redo() = sendCommand("redo")
    fun save() = sendCommand("simpan project ini")

    private suspend fun handleOutcome(outcome: CommandOutcome) {
        when (outcome.status) {
            "executed", "dry_run" -> {
                val text = outcome.message
                val verifications = outcome.record?.verifications.orEmpty().map { verification ->
                    (if (verification.passed) "✓ " else "✗ ") + verification.description
                }
                _state.update {
                    it.copy(
                        loading = false,
                        messages = it.messages + ChatMessage(text, ChatMessage.Role.ASSISTANT, outcome.status, verifications)
                    )
                }
                if (outcome.status == "executed" && outcome.record != null && policy.canApply(outcome.record)) {
                    val project = client.project()
                    if (project != null) {
                        editor.snapshotForLocalUndo(outcome.skillId ?: "ai-edit")
                        val applied = editor.applyProject(project)
                        if (!applied) {
                            _state.update { it.copy(error = "Renderer menolak hasil edit.") }
                        }
                        _state.update { it.copy(project = project) }
                        repository?.autosave(project)
                    }
                }
            }
            "approval_required" -> {
                _state.update {
                    it.copy(
                        loading = false,
                        pendingApproval = PendingApproval(outcome.utterance, outcome.skillId ?: "", outcome.message)
                    )
                }
            }
            "clarify" -> {
                _state.update {
                    it.copy(
                        loading = false,
                        question = outcome.question,
                        questionOptions = outcome.options,
                        messages = it.messages + ChatMessage(outcome.question ?: outcome.message, ChatMessage.Role.ASSISTANT, "clarify")
                    )
                }
            }
            else -> {
                _state.update {
                    it.copy(
                        loading = false,
                        error = outcome.message,
                        messages = it.messages + ChatMessage(outcome.message, ChatMessage.Role.ERROR, outcome.status)
                    )
                }
            }
        }
    }
}
