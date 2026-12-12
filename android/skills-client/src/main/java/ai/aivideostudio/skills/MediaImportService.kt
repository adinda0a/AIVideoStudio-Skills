package ai.aivideostudio.skills

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Media import through the Storage Access Framework.
 *
 * The file is copied into app storage so the renderer keeps working after the
 * user revokes the original URI. Metadata comes from MediaMetadataRetriever.
 * Nothing is uploaded.
 */
class MediaImportService(
    private val context: Context,
    private val importDir: File = File(context.filesDir, "imports")
) {

    data class ImportedMedia(val asset: MediaAsset, val localFile: File)

    suspend fun import(uri: Uri, kind: String, label: String? = null): ImportedMedia =
        withContext(Dispatchers.IO) {
            importDir.mkdirs()
            val extension = extensionFor(uri, kind)
            val target = File(importDir, "asset-${UUID.randomUUID()}.$extension")
            context.contentResolver.openInputStream(uri).use { input ->
                requireNotNull(input) { "Cannot open $uri" }
                target.outputStream().use { output -> input.copyTo(output) }
            }
            val metadata = probe(target)
            val asset = MediaAsset(
                id = "asset-${UUID.randomUUID()}",
                uri = target.toURI().toString(),
                kind = kind,
                duration = metadata.durationSeconds,
                width = metadata.width,
                height = metadata.height,
                hasAudio = metadata.hasAudio,
                label = label ?: target.name
            )
            ImportedMedia(asset, target)
        }

    data class MediaMetadata(
        val durationSeconds: Double,
        val width: Int?,
        val height: Int?,
        val hasAudio: Boolean
    )

    fun probe(file: File): MediaMetadata {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(file.absolutePath)
            val millis = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
            val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
            val hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
            MediaMetadata(millis / 1000.0, width, height, hasAudio)
        } finally {
            retriever.release()
        }
    }

    private fun extensionFor(uri: Uri, kind: String): String {
        val fromName = context.contentResolver.getType(uri)?.substringAfterLast('/')
        if (fromName != null && fromName.length in 2..5) return fromName
        return when (kind) {
            "audio" -> "m4a"
            "image" -> "jpg"
            else -> "mp4"
        }
    }
}
