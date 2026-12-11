package ai.aivideostudio.skills

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.serialization.json.Json

@Entity(tableName = "projects")
data class ProjectEntity(
    @PrimaryKey val id: String,
    val name: String,
    val revision: Int,
    val json: String,
    val updatedAt: Long
)

@Dao
interface ProjectDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(project: ProjectEntity)

    @Query("SELECT * FROM projects WHERE id = :id LIMIT 1")
    suspend fun find(id: String): ProjectEntity?

    @Query("SELECT * FROM projects ORDER BY updatedAt DESC")
    suspend fun recent(): List<ProjectEntity>

    @Query("DELETE FROM projects WHERE id = :id")
    suspend fun delete(id: String)
}

@Database(entities = [ProjectEntity::class], version = 1, exportSchema = true)
abstract class SkillsDatabase : RoomDatabase() {
    abstract fun projects(): ProjectDao
}

/**
 * Saves the current project JSON after every verified execution, so a crash
 * does not lose work. Media files are never touched.
 */
class ProjectRepository(
    private val dao: ProjectDao,
    private val json: Json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
) {
    suspend fun autosave(project: Project) {
        dao.upsert(
            ProjectEntity(
                id = project.id,
                name = project.name,
                revision = project.revision,
                json = json.encodeToString(Project.serializer(), project),
                updatedAt = System.currentTimeMillis()
            )
        )
    }

    suspend fun load(projectId: String): Project? {
        val entity = dao.find(projectId) ?: return null
        return runCatching { json.decodeFromString(Project.serializer(), entity.json) }.getOrNull()
    }

    suspend fun recentProjects(): List<Project> =
        dao.recent().mapNotNull { entity ->
            runCatching { json.decodeFromString(Project.serializer(), entity.json) }.getOrNull()
        }

    /** Delete only the saved project record. Media stays on the device. */
    suspend fun deleteProject(projectId: String) = dao.delete(projectId)
}
