package ai.aivideostudio.skills

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * HTTP client for the AIVideoStudio Skills engine.
 *
 * Every call is a real HTTP request to POST /api/command or POST /api/skill.
 * Errors are thrown as [SkillsException] so the UI can show the engine code.
 */
class SkillsClient(
    private val baseUrl: String,
    private val json: Json = Json { ignoreUnknownKeys = true; isLenient = true },
    private val timeoutMs: Int = 30_000
) {
    suspend fun health(): HealthInfo =
        json.decodeFromString(HealthInfo.serializer(), request("GET", "/api/health"))

    suspend fun project(): Project? =
        request("GET", "/api/project")
            .let { json.decodeFromString(ProjectResponse.serializer(), it) }
            .project

    suspend fun skills(): List<SkillManifest> {
        val body = json.parseToJsonElement(request("GET", "/api/skills")).jsonObject
        val array = body["skills"] as? JsonArray ?: return emptyList()
        return array.map { json.decodeFromString(SkillManifest.serializer(), it.toString()) }
    }

    suspend fun skillDetail(skillId: String): SkillDetail {
        val body = json.parseToJsonElement(request("GET", "/api/skills/$skillId")).jsonObject
        val skill = body["skill"]?.jsonObject ?: throw SkillsException("not_found", "Skill $skillId not found", 404)
        return SkillDetail(
            manifest = json.decodeFromString(SkillManifest.serializer(), skill["manifest"].toString()),
            versions = (skill["versions"] as? JsonArray)?.map { it.jsonPrimitive.content } ?: emptyList(),
            ready = skill["ready"]?.jsonPrimitive?.content == "true"
        )
    }

    /**
     * Send a natural language command.
     * @param clipIds clips selected in the editor, so "bagian ini" resolves.
     */
    suspend fun command(
        text: String,
        approved: Boolean = false,
        dryRun: Boolean = false,
        clipIds: List<String> = emptyList(),
        cueId: String? = null
    ): CommandOutcome = withContext(Dispatchers.IO) {
        val payload = buildJsonObject {
            put("text", text)
            put("approved", approved)
            put("dryRun", dryRun)
            if (clipIds.isNotEmpty()) {
                put("clipIds", buildJsonArray { clipIds.forEach { add(JsonPrimitive(it)) } })
            }
            cueId?.let { put("cueId", it) }
        }
        json.decodeFromString(CommandOutcome.serializer(), request("POST", "/api/command", payload.toString()))
    }

    suspend fun executeSkill(
        skillId: String,
        params: JsonObject = JsonObject(emptyMap()),
        approved: Boolean = false,
        dryRun: Boolean = false
    ): ExecutionRecord = withContext(Dispatchers.IO) {
        val payload = buildJsonObject {
            put("skillId", skillId)
            put("params", params)
            put("approved", approved)
            put("dryRun", dryRun)
        }
        val body = json.parseToJsonElement(request("POST", "/api/skill", payload.toString())).jsonObject
        json.decodeFromString(ExecutionRecord.serializer(), body["record"].toString())
    }

    suspend fun plan(steps: List<SkillStep>, approved: Boolean = false): ExecutionRecord? = withContext(Dispatchers.IO) {
        val payload = buildJsonObject {
            put("approved", approved)
            put("steps", buildJsonArray {
                steps.forEach { step ->
                    add(buildJsonObject {
                        put("skillId", step.skillId)
                        put("params", step.params)
                    })
                }
            })
        }
        val body = json.parseToJsonElement(request("POST", "/api/plan", payload.toString())).jsonObject
        val planBody = body["plan"]?.jsonObject ?: return@withContext null
        val records = planBody["records"] as? JsonArray ?: return@withContext null
        records.lastOrNull()?.let { json.decodeFromString(ExecutionRecord.serializer(), it.toString()) }
    }

    suspend fun select(clipIds: List<String>, cueId: String? = null): Unit = withContext(Dispatchers.IO) {
        val payload = buildJsonObject {
            put("clipIds", buildJsonArray { clipIds.forEach { add(JsonPrimitive(it)) } })
            cueId?.let { put("cueId", it) }
        }
        request("POST", "/api/select", payload.toString())
        Unit
    }

    data class SkillStep(val skillId: String, val params: JsonObject = JsonObject(emptyMap()))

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
                    val error = parsed?.get("record")?.jsonObject?.get("error")?.jsonObject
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

class SkillsException(
    val code: String,
    override val message: String,
    val httpStatus: Int
) : Exception(message)
