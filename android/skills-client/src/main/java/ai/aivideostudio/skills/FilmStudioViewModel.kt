package ai.aivideostudio.skills

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class FilmUiState(
    val loading: Boolean = false,
    val film: JsonObject? = null,
    val stage: String = "",
    val quality: JsonObject? = null,
    val generatedShots: Int = 0,
    val plannedShots: Int = 0,
    val error: String? = null
)

/**
 * Compose state holder for film production.
 *
 * Every action is a real request to the engine. The UI shows the stage and the
 * shot counts; it must not show a clip until the engine reports one.
 */
class FilmStudioViewModel(private val client: FilmClient) : ViewModel() {

    private val _state = MutableStateFlow(FilmUiState())
    val state: StateFlow<FilmUiState> = _state.asStateFlow()

    fun create(idea: String, genre: String? = null, durationMinutes: Double? = null) {
        run { client.create(idea, genre = genre, durationMinutes = durationMinutes) }
    }

    fun advance() {
        val id = filmId() ?: return
        run { client.advance(id) }
    }

    fun generateScenes(dryRun: Boolean = false) {
        val id = filmId() ?: return
        run {
            val result = client.generateScenes(id, dryRun = dryRun)
            result
        }
    }

    fun review() {
        val id = filmId() ?: return
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val report = client.review(id)
                _state.update { it.copy(loading = false, quality = report) }
            } catch (error: SkillsException) {
                _state.update { it.copy(loading = false, error = error.message) }
            }
        }
    }

    fun reviseDialogue(lineId: String, instruction: String) {
        val id = filmId() ?: return
        run { client.reviseDialogue(id, lineId, instruction) }
    }

    fun changeCamera(sceneId: String, shotId: String, reason: String, movement: String? = null) {
        val id = filmId() ?: return
        run { client.changeCamera(id, sceneId, shotId, reason, movement = movement) }
    }

    private fun filmId(): String? = _state.value.film?.get("id")?.jsonPrimitive?.content

    private fun run(action: suspend () -> JsonObject) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val film = action()
                val stage = film["stage"]?.jsonPrimitive?.content.orEmpty()
                _state.update {
                    it.copy(
                        loading = false,
                        film = film,
                        stage = stage,
                        generatedShots = countGenerated(film),
                        plannedShots = countPlanned(film)
                    )
                }
            } catch (error: SkillsException) {
                _state.update { it.copy(loading = false, error = error.message) }
            }
        }
    }

    private fun countPlanned(film: JsonObject): Int {
        val scenes = film["scenes"] as? kotlinx.serialization.json.JsonArray ?: return 0
        return scenes.sumOf { scene ->
            ((scene as? JsonObject)?.get("shots") as? kotlinx.serialization.json.JsonArray)?.size ?: 0
        }
    }

    private fun countGenerated(film: JsonObject): Int {
        val states = film["sceneStates"]?.jsonObject ?: return 0
        return states.values.sumOf { state ->
            val generations = (state as? JsonObject)?.get("generations") as? kotlinx.serialization.json.JsonArray
            generations?.count { record ->
                val status = (record as? JsonObject)?.get("status")?.jsonPrimitive?.content
                status == "generated" || status == "pending"
            } ?: 0
        }
    }
}
