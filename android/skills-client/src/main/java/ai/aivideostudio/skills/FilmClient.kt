package ai.aivideostudio.skills

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * Client for the film production API.
 *
 * The film document stays a JSON object on purpose: the engine owns the
 * schema, and the app can render fields it knows without a second model.
 */
class FilmClient(
    private val baseUrl: String,
    private val json: Json = Json { ignoreUnknownKeys = true; isLenient = true },
    private val timeoutMs: Int = 30_000
) {

    suspend fun create(
        idea: String,
        genre: String? = null,
        styleId: String? = null,
        durationMinutes: Double? = null,
        title: String? = null
    ): JsonObject = withContext(Dispatchers.IO) {
        val payload = buildJsonObject {
            put("idea", idea)
            genre?.let { put("genre", it) }
            styleId?.let { put("styleId", it) }
            durationMinutes?.let { put("durationMinutes", it) }
            title?.let { put("title", it) }
        }
        filmFrom(request("POST", "/api/film", payload.toString()))
    }

    suspend fun list(): List<JsonObject> = withContext(Dispatchers.IO) {
        val body = json.parseToJsonElement(request("GET", "/api/film")).jsonObject
        (body["projects"] as? kotlinx.serialization.json.JsonArray)
            ?.mapNotNull { it as? JsonObject }
            .orEmpty()
    }

    suspend fun get(id: String): JsonObject = withContext(Dispatchers.IO) {
        filmFrom(request("GET", "/api/film/$id"))
    }

    suspend fun advance(id: String, force: Boolean = false, reason: String? = null): JsonObject =
        withContext(Dispatchers.IO) {
            val payload = buildJsonObject {
                put("force", force)
                reason?.let { put("reason", it) }
            }
            filmFrom(request("POST", "/api/film/$id/advance", payload.toString()))
        }

    suspend fun runTo(id: String, stage: String, force: Boolean = false): JsonObject =
        withContext(Dispatchers.IO) {
            val payload = buildJsonObject {
                put("stage", stage)
                put("force", force)
            }
            filmFrom(request("POST", "/api/film/$id/run-to", payload.toString()))
        }

    suspend fun generateScenes(id: String, dryRun: Boolean = false, adapterId: String? = null): JsonObject =
        withContext(Dispatchers.IO) {
            val payload = buildJsonObject {
                put("dryRun", dryRun)
                adapterId?.let { put("adapterId", it) }
            }
            request("POST", "/api/film/$id/generate-scenes", payload.toString()).let {
                json.parseToJsonElement(it).jsonObject
            }
        }

    suspend fun regenerateScene(id: String, sceneId: String): JsonObject = withContext(Dispatchers.IO) {
        val payload = buildJsonObject { put("sceneId", sceneId) }
        request("POST", "/api/film/$id/regenerate-scene", payload.toString()).let {
            json.parseToJsonElement(it).jsonObject
        }
    }

    suspend fun review(id: String): JsonObject = withContext(Dispatchers.IO) {
        val body = json.parseToJsonElement(request("GET", "/api/film/$id/quality")).jsonObject
        body["report"] as? JsonObject
            ?: throw SkillsException("invalid_response", "No quality report in the response.", 200)
    }

    suspend fun reviseDialogue(id: String, lineId: String, instruction: String, sceneId: String? = null): JsonObject =
        withContext(Dispatchers.IO) {
            val payload = buildJsonObject {
                put("lineId", lineId)
                put("instruction", instruction)
                sceneId?.let { put("sceneId", it) }
            }
            request("POST", "/api/film/$id/revise-dialogue", payload.toString()).let {
                json.parseToJsonElement(it).jsonObject
            }
        }

    suspend fun changeCamera(
        id: String,
        sceneId: String,
        shotId: String,
        reason: String,
        movement: String? = null,
        shotSize: String? = null
    ): JsonObject = withContext(Dispatchers.IO) {
        val payload = buildJsonObject {
            put("sceneId", sceneId)
            put("shotId", shotId)
            put("reason", reason)
            movement?.let { put("movement", it) }
            shotSize?.let { put("shotSize", it) }
        }
        request("POST", "/api/film/$id/camera", payload.toString()).let {
            json.parseToJsonElement(it).jsonObject
        }
    }

    private fun filmFrom(body: String): JsonObject {
        val root = json.parseToJsonElement(body).jsonObject
        root["film"]?.jsonObject?.let { return it }
        if (root["stage"] != null) return root
        throw SkillsException("invalid_response", "The film response has no film object.", 200)
    }

    private suspend fun request(method: String, path: String, body: String? = null): String =
        withContext(Dispatchers.IO) {
            val connection = (URL("${baseUrl.trimEnd('/')}$path").openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                setRequestProperty("accept", "application/json")
                if (body != null) {
                    doOutput = true
                    setRequestProperty("content-type", "application/json; charset=utf-8")
                }
            }
            try {
                if (body != null) {
                    connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                }
                val status = connection.responseCode
                val stream = if (status in 200..299) connection.inputStream else connection.errorStream
                val responseBody = stream?.bufferedReader()?.use { it.readText() } ?: ""
                if (status !in 200..299) {
                    val parsed = runCatching { json.parseToJsonElement(responseBody).jsonObject }.getOrNull()
                    val error = parsed?.get("error")?.jsonObject
                    val code = error?.get("code")?.jsonPrimitive?.content
                        ?: parsed?.get("status")?.jsonPrimitive?.content
                        ?: "http_$status"
                    val message = error?.get("message")?.jsonPrimitive?.content
                        ?: parsed?.get("message")?.jsonPrimitive?.content
                        ?: "Request failed with HTTP $status"
                    throw SkillsException(code, message, status)
                }
                responseBody
            } catch (error: IOException) {
                throw SkillsException("io_error", error.message ?: "Network error", 0)
            } finally {
                connection.disconnect()
            }
        }
}
