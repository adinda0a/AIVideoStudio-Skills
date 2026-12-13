# Katalog Skill

Dokumen ini dibuat otomatis dari registry dengan `npm run docs:skills`.
Total: **87 skill** dalam 7 kategori.

## Ringkasan

| Skill | Versi | Kategori | Deskripsi |
| --- | --- | --- | --- |
| `ai.background_remove` | 1.0.0 | ai | Request a background removal mask from the provider and store it on the clip. |
| `ai.creative_suggestions` | 1.0.0 | ai | Ask the provider for creative edit ideas based on the project facts. |
| `ai.image_enhance` | 1.0.0 | ai | Improve image quality with the configured enhancement provider. |
| `ai.image_generate` | 1.0.0 | ai | Generate an image with the configured provider and place it on the timeline. |
| `ai.object_remove` | 1.0.0 | ai | Request an object-removal mask for the selected clips. |
| `ai.scene_detect` | 1.0.0 | ai | Ask the provider for scene boundaries and split clips at those boundaries. |
| `ai.subject_detect` | 1.0.0 | ai | Ask the provider which subjects appear in a clip and how confident it is. |
| `ai.track_subject` | 1.0.0 | ai | Track a subject with the provider and store the motion path on the clip. |
| `ai.video_enhance` | 1.0.0 | ai | Improve video quality with the configured enhancement provider. |
| `ai.video_generate` | 1.0.0 | ai | Generate a video clip with the configured provider and place it on the timeline. |
| `analysis.beats` | 1.0.0 | analysis | Report detected beats and the current tempo of the project. |
| `analysis.clip_info` | 1.0.0 | analysis | Report the settings of one clip: timing, speed, colour, effects, transitions and keyframes. |
| `analysis.edit_suggestions` | 1.0.0 | analysis | Give rule-based suggestions from the real project state: missing subtitles, long clips, unaligned cuts, wrong aspect ratio. |
| `analysis.timeline_gaps` | 1.0.0 | analysis | List empty spaces between clips on every track. |
| `analysis.track_stats` | 1.0.0 | analysis | Report per-track length, clip count and lock state. |
| `analysis.video_summary` | 1.0.0 | analysis | Report duration, clip count, resolution, gaps, subtitles, beats and unused media for the current project. |
| `audio.audio_analysis` | 1.0.0 | audio | Report audio clips, loudest and quietest gains, muted tracks and total audio coverage. |
| `audio.beat_detect` | 1.0.0 | audio | Detect beats from decoded PCM samples (mono, -1..1) and store beat markers on the project. The Android app decodes audio with Media3 and sends the samples. |
| `audio.beat_sync` | 1.0.0 | audio | Move clip starts onto the nearest detected beat without breaking neighbour order. |
| `audio.duck_music` | 1.0.0 | audio | Lower music volume during speech segments using volume keyframes. |
| `audio.fade_in` | 1.0.0 | audio | Fade an audio clip in over a number of seconds. |
| `audio.fade_out` | 1.0.0 | audio | Fade an audio clip out over a number of seconds. |
| `audio.merge` | 1.0.0 | audio | Merge two touching audio clips from the same source. |
| `audio.noise_reduction` | 1.0.0 | audio | Store noise reduction settings for the renderer: reduction floor, high-pass filter and smoothing. |
| `audio.trim` | 1.0.0 | audio | Shorten an audio clip from its start or end. |
| `audio.voice_enhance` | 1.0.0 | audio | Store voice enhancement settings: presence boost, de-esser and compressor. |
| `audio.voice_over` | 1.0.0 | audio | Import a recorded voice-over file onto the audio track at a start time. |
| `audio.volume` | 1.0.0 | audio | Set the volume of a clip from 0 to 2 (0 = silent, 1 = original, 2 = +6 dB). |
| `bridge.capabilities` | 1.0.0 | system | List every registered adapter, its commands, limits and configuration state. |
| `bridge.explain` | 1.0.0 | system | Say which adapter can run a command, or why none can run it. |
| `bridge.generate` | 1.0.0 | ai | Send one platform-neutral command to the best configured adapter. Returns the provider asset or job id; it never invents media. |
| `film.animation_plan` | 1.0.0 | ai | Build character motion, expression, lip sync visemes and motion continuity for one shot. |
| `film.camera_plan` | 1.0.0 | ai | Choose shot size, angle, movement, lens, depth of field, lighting and palette for one action beat. |
| `film.continuity_check` | 1.0.0 | analysis | Check a script object for missing transitions, unknown speakers, duplicate lines and speakers outside the action. |
| `film.production_plan` | 1.0.0 | ai | Turn one idea into a full pre-production plan: story, script, characters, storyboard, cinematography, audio and a quality report. |
| `film.revise_dialogue` | 1.0.0 | ai | Revise a dialogue line with an instruction such as shorter, softer, firmer or sadder. |
| `film.tokusatsu_design` | 1.0.0 | ai | Create an original suit hero, armor, transformation sequence, monster, giant battle and sound design. |
| `social.fit_duration` | 1.0.0 | social | Shorten every clip so the whole edit fits inside a maximum duration. |
| `social.reels` | 1.0.0 | social | Format the project for Instagram Reels style: vertical frame, safe area and readable captions. |
| `social.shorts` | 1.0.0 | social | Format the project for YouTube Shorts style: vertical frame, safe area and readable captions. |
| `social.square` | 1.0.0 | social | Format the project for Square social post: vertical frame, safe area and readable captions. |
| `social.tiktok` | 1.0.0 | social | Format the project for TikTok style: vertical frame, safe area and readable captions. |
| `studio.music` | 1.0.0 | audio | Run a music generation job with a configured provider, save the audio asset and add it to the audio track. |
| `studio.produce` | 1.0.0 | ai | Choose a configured provider by capability, run a real generation job, save the media as an asset and add a real clip. Fails when no provider can do it. |
| `subtitle.add` | 1.0.0 | subtitle | Add one subtitle cue with start time, end time and text. |
| `subtitle.automatic` | 1.0.0 | subtitle | Create subtitle cues from a transcript. Accepts transcript segments directly, or calls a configured speech-to-text provider. |
| `subtitle.delete` | 1.0.0 | subtitle | Delete one subtitle cue. |
| `subtitle.edit` | 1.0.0 | subtitle | Change the text or timing of one subtitle cue. |
| `subtitle.export` | 1.0.0 | subtitle | Convert the subtitle track to SRT or WebVTT text. |
| `subtitle.import` | 1.0.0 | subtitle | Parse SRT or WebVTT text and replace the subtitle track with it. |
| `subtitle.normalize` | 1.0.0 | subtitle | Clamp cue end times to the project duration and remove overlaps. |
| `subtitle.shift` | 1.0.0 | subtitle | Move every subtitle cue earlier or later by a number of seconds. |
| `subtitle.style` | 1.0.0 | subtitle | Change subtitle font size, position, text colour and background. |
| `subtitle.text_animation` | 1.0.0 | subtitle | Add an entrance animation to all cues or one cue. |
| `subtitle.translate` | 1.0.0 | subtitle | Translate subtitle cues with a configured translation provider, or with a supplied translation map. |
| `system.history` | 1.0.0 | system | Report how many undo and redo steps are available. |
| `system.load_project` | 1.0.0 | system | Replace the open project with a saved project file. This needs approval. |
| `system.project_info` | 1.0.0 | system | Report the project name, duration, revision, frame and policy facts. |
| `system.redo` | 1.0.0 | system | Redo the change that was undone last. |
| `system.save_project` | 1.0.0 | system | Write the project to a JSON file in the workspace. Media files are not moved or deleted. |
| `system.undo` | 1.0.0 | system | Undo the last committed change on the timeline or in the project. |
| `video.add_clip` | 1.0.0 | video | Place a media asset on the timeline at a start time. |
| `video.blur` | 1.0.0 | video | Apply a gaussian blur to a clip. Radius is in pixels relative to a 1080p frame. |
| `video.brightness` | 1.0.0 | video | Change the brightness of a clip. Mode "delta" adds to the current value, mode "set" replaces it. |
| `video.cinematic_edit` | 1.0.0 | video | Apply a cinematic look: film grade, vignette, film grain, soft crossfades, 24 fps and optional letterbox. |
| `video.clip_delete` | 1.0.0 | video | Delete a clip from the timeline. This needs user approval. |
| `video.close_gaps` | 1.0.0 | video | Remove empty spaces between clips on one track or on all tracks. |
| `video.color_grade` | 1.0.0 | video | Adjust brightness, contrast, saturation, temperature, exposure and gamma, or apply a style preset. |
| `video.contrast` | 1.0.0 | video | Change the contrast of a clip. Mode "delta" adds to the current value, mode "set" replaces it. |
| `video.crop` | 1.0.0 | video | Crop the visible area of a clip. Fractions are relative to the frame (0 - 0.45). |
| `video.duplicate_clip` | 1.0.0 | video | Copy a clip and place the copy after it. |
| `video.effect` | 1.0.0 | video | Add a named visual effect (vignette, film grain, glitch, VHS, glow, light leak, shake, letterbox). |
| `video.flip` | 1.0.0 | video | Mirror a clip horizontally or vertically. |
| `video.keyframe` | 1.0.0 | video | Add an animation keyframe for a property at a time inside the clip. |
| `video.mask` | 1.0.0 | video | Add a shape mask to a clip for selective effects. |
| `video.merge` | 1.0.0 | video | Merge two touching clips that use the same asset and speed into one clip. |
| `video.move_clip` | 1.0.0 | video | Move a clip to a new start time on its track. |
| `video.resize` | 1.0.0 | video | Change the project frame size and aspect ratio with a standard preset. |
| `video.reverse` | 1.0.0 | video | Play a clip backwards. |
| `video.rotate` | 1.0.0 | video | Rotate a clip clockwise by a number of degrees. |
| `video.saturation` | 1.0.0 | video | Change the saturation of a clip. Mode "delta" adds to the current value, mode "set" replaces it. |
| `video.sharpen` | 1.0.0 | video | Sharpen a soft clip. |
| `video.slow_motion` | 1.0.0 | video | Slow a clip down and keep the audio pitch natural. |
| `video.speed` | 1.0.0 | video | Set playback speed from 0.1x to 8x. The clip keeps its start and source range. |
| `video.split` | 1.0.0 | video | Split one clip into two clips at an absolute timeline time. |
| `video.transition` | 1.0.0 | video | Set the incoming or outgoing transition of a clip. |
| `video.trim` | 1.0.0 | video | Shorten a clip from its start or its end by a number of seconds, or set the edge to an absolute time. |

## Kategori: ai

### `ai.background_remove` (1.0.0)

Request a background removal mask from the provider and store it on the clip.

- **Izin:** project:read, timeline:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project, clips
- **Output:** clips, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipIds` | clipRefList | tidak | - | Clip ids. Default: every video clip. |

**Contoh perintah:**
- "Hapus background videonya."

**Petunjuk:**

Use when the user wants the subject isolated. The renderer applies the mask.

### `ai.creative_suggestions` (1.0.0)

Ask the provider for creative edit ideas based on the project facts.

- **Izin:** project:read, ai:network
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** suggestions, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `focus` | string | tidak | - | What to focus on, for example "hook" or "ending". |

**Contoh perintah:**
- "Kasih ide kreatif buat video ini."

**Petunjuk:**

Use when the user asks for ideas. The project facts are sent to the provider.

### `ai.image_enhance` (1.0.0)

Improve image quality with the configured enhancement provider.

- **Izin:** project:read, timeline:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project, clips
- **Output:** clipId, provider, strength

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `strength` | number | tidak | 0.6 | 0 - 1. |

**Contoh perintah:**
- "Jernihkan videonya pakai AI."

**Petunjuk:**

Use for "enhance", "upscale", "jernihkan".

### `ai.image_generate` (1.0.0)

Generate an image with the configured provider and place it on the timeline.

- **Izin:** project:read, timeline:write, media:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** assetId, clipId, uri, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `prompt` | string | ya | - | What to generate. |
| `duration` | number | tidak | 3 | Seconds on the timeline. |
| `start` | number | tidak | - | Timeline start. Default: end of the video track. |

**Contoh perintah:**
- "Buatkan gambar matahari terbenam pakai AI."

**Petunjuk:**

Use when the user asks AI to create an image. Requires ai:network and ai:generate permission plus a provider.

### `ai.object_remove` (1.0.0)

Request an object-removal mask for the selected clips.

- **Izin:** project:read, timeline:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project, clips
- **Output:** clips, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipIds` | clipRefList | tidak | - | Clip ids. Default: every video clip. |
| `description` | string | ya | - | The object to remove. |

**Contoh perintah:**
- "Hapus orang di belakang."

**Petunjuk:**

Use for "hapus objek". The renderer applies the mask per frame.

### `ai.scene_detect` (1.0.0)

Ask the provider for scene boundaries and split clips at those boundaries.

- **Izin:** project:read, timeline:write, ai:network
- **Dependensi:** tidak ada
- **Butuh input:** project, clips
- **Output:** scenes, splits, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `minSceneLength` | number | tidak | 0.6 | Ignore scenes shorter than this. |

**Contoh perintah:**
- "Deteksi scene videonya."

**Petunjuk:**

Use for "deteksi scene", "scene detection". This splits clips at real boundaries.

### `ai.subject_detect` (1.0.0)

Ask the provider which subjects appear in a clip and how confident it is.

- **Izin:** project:read, ai:network
- **Dependensi:** tidak ada
- **Butuh input:** project, clips
- **Output:** subjects, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |

**Contoh perintah:**
- "Ada siapa di video ini?"

**Petunjuk:**

Use for questions about people or objects in the footage.

### `ai.track_subject` (1.0.0)

Track a subject with the provider and store the motion path on the clip.

- **Izin:** project:read, timeline:write, ai:network
- **Dependensi:** tidak ada
- **Butuh input:** project, clips
- **Output:** points, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `label` | string | ya | - | Subject label to follow. |
| `smoothing` | number | tidak | 0.5 | 0 - 1 path smoothing. |

**Contoh perintah:**
- "Ikuti orang ini sepanjang video."

**Petunjuk:**

Use for "tracking", "ikuti objek". The renderer applies the path.

### `ai.video_enhance` (1.0.0)

Improve video quality with the configured enhancement provider.

- **Izin:** project:read, timeline:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project, clips
- **Output:** clipId, provider, strength

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `strength` | number | tidak | 0.6 | 0 - 1. |

**Contoh perintah:**
- "Jernihkan videonya pakai AI."

**Petunjuk:**

Use for "enhance", "upscale", "jernihkan".

### `ai.video_generate` (1.0.0)

Generate a video clip with the configured provider and place it on the timeline.

- **Izin:** project:read, timeline:write, media:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** assetId, clipId, uri, provider

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `prompt` | string | ya | - | What to generate. |
| `duration` | number | tidak | 5 | Seconds. |
| `start` | number | tidak | - | Timeline start. Default: end of the video track. |

**Contoh perintah:**
- "Buat video drone AI 5 detik."

**Petunjuk:**

Use when the user asks AI to create footage. Requires a video-generation provider.

### `bridge.generate` (1.0.0)

Send one platform-neutral command to the best configured adapter. Returns the provider asset or job id; it never invents media.

- **Izin:** project:read, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** adapterId, status, media, request

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `command` | enum (text-to-video / image-to-video / video-to-video / text-to-image / image-edit / character-generation / scene-generation / camera-movement / animation / dialogue / voice-generation / voice-conversion / lip-sync / music-generation / sound-effects / speech-to-text / background-removal / image-enhancement / video-enhancement / video-editing / subtitle-generation / export) | ya | - | Command kind. |
| `prompt` | string | tidak | - | Main prompt for the provider. |
| `text` | string | tidak | - | Text to speak or transcribe context. |
| `imageUri` | string | tidak | - | Reference image for image-to-video. |
| `videoUri` | string | tidak | - | Source video for video-to-video. |
| `durationSeconds` | number | tidak | - | Requested duration. |
| `aspectRatio` | string | tidak | - | For example 16:9. |
| `adapterId` | string | tidak | - | Force one adapter. |
| `dryRun` | boolean | tidak | false | Build the request and do not send it. |

**Contoh perintah:**
- "Buat video drone 5 detik dengan provider AI."

**Petunjuk:**

Use for generation through one adapter. Needs ai:network and ai:generate. If no adapter is configured the skill fails with PROVIDER_NOT_CONFIGURED.

### `film.animation_plan` (1.0.0)

Build character motion, expression, lip sync visemes and motion continuity for one shot.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** animation, motion, expressions, lipSync

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `action` | string | ya | - | What happens in the shot. |
| `text` | string | tidak | - | Dialogue text for lip sync. |
| `characterIds` | clipRefList | tidak | - | Character ids in the shot. |
| `durationSeconds` | number | tidak | 4 | Shot duration. |
| `styleId` | enum (anime / cinematic-anime / tokusatsu / superhero / fantasy / sci-fi / adventure / horror / action / drama / animation-2d / animation-3d / realistic-cinematic) | tidak | - | Visual style preset. |
| `emotion` | string | tidak | "neutral" | Emotion of the line. |

**Contoh perintah:**
- "Buat animasi berjalan dengan dialog untuk shot ini."

**Petunjuk:**

Use to preview animation and lip sync data. Lip sync is computed from the text; no audio is generated.

### `film.camera_plan` (1.0.0)

Choose shot size, angle, movement, lens, depth of field, lighting and palette for one action beat.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** camera, movementReason

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `action` | string | ya | - | What happens in the shot. |
| `emotion` | string | tidak | "neutral" | Emotional beat of the shot. |
| `styleId` | enum (anime / cinematic-anime / tokusatsu / superhero / fantasy / sci-fi / adventure / horror / action / drama / animation-2d / animation-3d / realistic-cinematic) | tidak | - | Visual style preset. |
| `shotSize` | enum (extreme-wide / wide / full / medium / close-up / extreme-close-up / over-the-shoulder / point-of-view) | tidak | - | Force a shot size. |

**Contoh perintah:**
- "Kamera apa yang cocok untuk adegan kejar-kejaran?"

**Petunjuk:**

Use when the user asks for a camera choice. The movement always comes with a reason linked to the action.

### `film.production_plan` (1.0.0)

Turn one idea into a full pre-production plan: story, script, characters, storyboard, cinematography, audio and a quality report.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** title, logline, genre, characters, script, scenes, cinematography, audio, quality

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `idea` | string | ya | - | The film idea in one or two sentences. |
| `title` | string | tidak | - | Optional working title. |
| `genre` | enum (anime / cinematic-anime / tokusatsu / superhero / fantasy / sci-fi / adventure / horror / action / drama / animation-2d / animation-3d / realistic-cinematic) | tidak | - | Film genre. |
| `styleId` | enum (anime / cinematic-anime / tokusatsu / superhero / fantasy / sci-fi / adventure / horror / action / drama / animation-2d / animation-3d / realistic-cinematic) | tidak | - | Visual style preset. |
| `durationMinutes` | number | tidak | 2 | Target runtime in minutes. |
| `shotsPerScene` | integer | tidak | 4 | Shots per scene for the storyboard. |

**Contoh perintah:**
- "Buat rencana film tokusatsu tentang pahlawan yang melindungi kota dari monster raksasa."

**Petunjuk:**

Use when the user wants a film plan from an idea. This is a deterministic story engine, not an LLM. It creates original characters and no copyrighted assets.

### `film.revise_dialogue` (1.0.0)

Revise a dialogue line with an instruction such as shorter, softer, firmer or sadder.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** line, change

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `line` | json | ya | - | The dialogue line object. |
| `instruction` | string | ya | - | How to revise the line. |

**Contoh perintah:**
- "Bikin dialog ini lebih lembut."

**Petunjuk:**

Use when the user asks to change one line. Unknown instructions are appended as a note instead of being ignored.

### `film.tokusatsu_design` (1.0.0)

Create an original suit hero, armor, transformation sequence, monster, giant battle and sound design.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** hero, transformation, monster, battle, effects, soundDesign

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `heroName` | string | ya | - | Original hero name. |
| `motif` | string | tidak | "storm falcon" | Design motif, for example "storm falcon". |
| `primaryColor` | string | tidak | "deep red" | Primary armor color. |
| `secondaryColor` | string | tidak | "silver" | Secondary armor color. |
| `monsterName` | string | tidak | - | Original monster name. |
| `giant` | boolean | tidak | true | Build a giant battle. |

**Contoh perintah:**
- "Buat desain hero tokusatsu bermotif elang badai."

**Petunjuk:**

Use for a tokusatsu request. The design is original and uses generic suit-hero craft, not an existing franchise.

### `studio.produce` (1.0.0)

Choose a configured provider by capability, run a real generation job, save the media as an asset and add a real clip. Fails when no provider can do it.

- **Izin:** project:read, timeline:write, media:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** jobId, status, asset, clipId

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `prompt` | string | ya | - | What to generate. |
| `kind` | enum (text-to-video / image-to-video / video-to-video / text-to-image / image-edit / character-generation / scene-generation / camera-movement / animation / dialogue / voice-generation / voice-conversion / lip-sync / music-generation / sound-effects / speech-to-text / background-removal / image-enhancement / video-enhancement / video-editing / subtitle-generation / export) | tidak | "text-to-video" | Universal command kind. |
| `durationSeconds` | number | tidak | - | Requested duration. |
| `aspectRatio` | string | tidak | - | For example 16:9. |
| `adapterId` | string | tidak | - | Force one adapter. |
| `insert` | boolean | tidak | true | Add the result to the timeline. |
| `detach` | boolean | tidak | false | Return the job without waiting. |

**Contoh perintah:**
- "Buat video anime seorang pendekar berjalan di tengah hujan malam, durasi 10 detik."

**Petunjuk:**

Use for a real generation request. Needs ai:network, ai:generate, media:write. Fails with NO_CAPABLE_ADAPTER when no provider is configured.

## Kategori: analysis

### `analysis.beats` (1.0.0)

Report detected beats and the current tempo of the project.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** beatCount, bpm, beats

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Beat musiknya di mana saja?"

**Petunjuk:**

Use when the user asks about beat data.

### `analysis.clip_info` (1.0.0)

Report the settings of one clip: timing, speed, colour, effects, transitions and keyframes.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clip, asset

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip to inspect. |

**Contoh perintah:**
- "Detail klip ini apa?"

**Petunjuk:**

Use when the user asks about one clip.

### `analysis.edit_suggestions` (1.0.0)

Give rule-based suggestions from the real project state: missing subtitles, long clips, unaligned cuts, wrong aspect ratio.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** suggestions

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `goal` | enum (general / engagement / cinematic / social) | tidak | "general" | What the suggestions should aim for. |

**Contoh perintah:**
- "Ada saran buat video ini?"

**Petunjuk:**

Use when the user asks for ideas or feedback. Every suggestion cites a measured fact.

### `analysis.timeline_gaps` (1.0.0)

List empty spaces between clips on every track.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** gaps, count

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Ada bagian kosong di timeline?"

**Petunjuk:**

Use when the user asks about empty parts of the timeline.

### `analysis.track_stats` (1.0.0)

Report per-track length, clip count and lock state.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** tracks

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Track mana yang paling panjang?"

**Petunjuk:**

Use when the user asks about tracks.

### `analysis.video_summary` (1.0.0)

Report duration, clip count, resolution, gaps, subtitles, beats and unused media for the current project.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** duration, clipCount, trackCount, resolution, fps, gaps, subtitleCount, beatCount, unusedAssets

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Video ini isinya apa saja?"

**Petunjuk:**

Use when the user asks about the project: length, resolution, clips, subtitles.

### `film.continuity_check` (1.0.0)

Check a script object for missing transitions, unknown speakers, duplicate lines and speakers outside the action.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** issues, errors, ok

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `script` | json | ya | - | Script object with a scenes array. |
| `characters` | json | ya | - | Array of character objects. |

**Contoh perintah:**
- "Cek kontinuitas script film ini."

**Petunjuk:**

Use before the storyboard stage. Duplicate line ids and unknown speakers are errors.

## Kategori: audio

### `audio.audio_analysis` (1.0.0)

Report audio clips, loudest and quietest gains, muted tracks and total audio coverage.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, audio
- **Output:** audioClipCount, averageVolume, mutedTracks, coverage

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Cek audionya."

**Petunjuk:**

Use when the user asks about audio levels or audio clips.

### `audio.beat_detect` (1.0.0)

Detect beats from decoded PCM samples (mono, -1..1) and store beat markers on the project. The Android app decodes audio with Media3 and sends the samples.

- **Izin:** project:read, audio:write, media:read
- **Dependensi:** tidak ada
- **Butuh input:** project, audio
- **Output:** bpm, beats, onsetCount

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `samples` | numberList | ya | - | Mono PCM samples between -1 and 1. Get them from Media3 or MediaCodec on the device. |
| `sampleRate` | integer | tidak | 44100 | Sample rate in Hz. |

**Contoh perintah:**
- "Ikuti beat musiknya."

**Petunjuk:**

Use when the user wants beat sync. Provide samples from the device decoder; a provider is not needed.

### `audio.beat_sync` (1.0.0)

Move clip starts onto the nearest detected beat without breaking neighbour order.

- **Izin:** project:read, audio:write, timeline:write
- **Dependensi:** audio.beat_detect
- **Butuh input:** project, timeline, clips
- **Output:** snapped, skipped

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `maxShift` | number | tidak | 0.35 | Largest allowed shift in seconds. |

**Contoh perintah:**
- "Ikuti beat musiknya."

**Petunjuk:**

Run audio.beat_detect first. This skill only moves existing cuts.

### `audio.duck_music` (1.0.0)

Lower music volume during speech segments using volume keyframes.

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** start, end, duckTo

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `musicClipId` | clipRef | ya | - | Music clip to lower. |
| `voiceClipId` | clipRef | ya | - | Voice clip that should stay clear. |
| `duckTo` | number | tidak | 0.25 | Music volume during speech, 0 - 1. |
| `transition` | number | tidak | 0.2 | Ramp seconds. |

**Contoh perintah:**
- "Turunin musik saat ada suara."

**Petunjuk:**

Use when speech and music compete. The voice clip must overlap the music clip.

### `audio.fade_in` (1.0.0)

Fade an audio clip in over a number of seconds.

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, fade

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `duration` | number | tidak | 1 | Fade length in seconds. |

**Contoh perintah:**
- "Fade in musiknya."

**Petunjuk:**

Use for "fade in". The fade is stored as volume keyframes plus an effect.

### `audio.fade_out` (1.0.0)

Fade an audio clip out over a number of seconds.

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, fade

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `duration` | number | tidak | 1 | Fade length in seconds. |

**Contoh perintah:**
- "Fade out di akhir."

**Petunjuk:**

Use for "fade out".

### `audio.merge` (1.0.0)

Merge two touching audio clips from the same source.

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, duration

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `firstClipId` | clipRef | ya | - | Earlier audio clip. |
| `secondClipId` | clipRef | ya | - | Later audio clip. |

**Contoh perintah:**
- "Gabungkan musik ini."

**Petunjuk:**

Use when two audio parts must become one.

### `audio.noise_reduction` (1.0.0)

Store noise reduction settings for the renderer: reduction floor, high-pass filter and smoothing.

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, effect

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `reductionDb` | number | tidak | 12 | Noise floor to remove, 0 - 60 dB. |
| `highPassHz` | number | tidak | 80 | High-pass cut, 20 - 400 Hz. |
| `smoothing` | number | tidak | 0.5 | 0 - 1. |

**Contoh perintah:**
- "Kurangi noise angin."

**Petunjuk:**

Use for "noise", "bising", "suara kotor". The Android renderer runs the filter chain.

### `audio.trim` (1.0.0)

Shorten an audio clip from its start or end.

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, start, duration

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `edge` | enum (start / end) | ya | - | Which edge. |
| `amount` | number | ya | - | Seconds to remove. |

**Contoh perintah:**
- "Potong musik awalnya."

**Petunjuk:**

Use for trimming music or voice-over.

### `audio.voice_enhance` (1.0.0)

Store voice enhancement settings: presence boost, de-esser and compressor.

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, presenceDb

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `strength` | number | tidak | 0.6 | 0 - 1. |

**Contoh perintah:**
- "Bikin suara vokalnya lebih jelas."

**Petunjuk:**

Use for "vokal", "voice", "suara lebih jelas".

### `audio.voice_over` (1.0.0)

Import a recorded voice-over file onto the audio track at a start time.

- **Izin:** project:read, audio:write, media:read, media:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** assetId, clipId, start

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `uri` | string | ya | - | Content URI or file path of the recording. |
| `duration` | number | ya | - | Length of the recording in seconds. |
| `start` | number | tidak | 0 | Timeline start in seconds. |
| `volume` | number | tidak | 1 | 0 - 2. |

**Contoh perintah:**
- "Tambahin voice over aku."

**Petunjuk:**

Use when the user records or imports narration. The file must already exist and be readable.

### `audio.volume` (1.0.0)

Set the volume of a clip from 0 to 2 (0 = silent, 1 = original, 2 = +6 dB).

- **Izin:** project:read, audio:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, volume, gainDb

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `volume` | number | ya | - | 0 to 2. |

**Contoh perintah:**
- "Kecilkan volume musiknya."

**Petunjuk:**

Use for "volume", "suara", "kecilkan", "besarkan". Keep music under 0.4 when speech is present.

### `studio.music` (1.0.0)

Run a music generation job with a configured provider, save the audio asset and add it to the audio track.

- **Izin:** project:read, timeline:write, audio:write, media:write, ai:network, ai:generate
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** jobId, asset, clipId

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `prompt` | string | ya | - | Music description. |
| `durationSeconds` | number | tidak | - | Requested duration. |
| `adapterId` | string | tidak | - | Force one adapter. |

**Contoh perintah:**
- "Tambahkan musik yang cocok."

**Petunjuk:**

Use when the user asks for background music. Needs a provider that supports music-generation.

## Kategori: social

### `social.fit_duration` (1.0.0)

Shorten every clip so the whole edit fits inside a maximum duration.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** before, after, clips

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `maxDuration` | number | ya | - | Maximum length in seconds. |

**Contoh perintah:**
- "Bikin maksimal 60 detik."

**Petunjuk:**

Use when the user names a maximum length. This shortens clips, it does not delete them.

### `social.reels` (1.0.0)

Format the project for Instagram Reels style: vertical frame, safe area and readable captions.

- **Izin:** project:read, timeline:write, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** preset, width, height, notes

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Buat seperti video Instagram Reels style."

**Petunjuk:**

Use for "reels" style requests. The preset never invents footage; it reformats the edit.

### `social.shorts` (1.0.0)

Format the project for YouTube Shorts style: vertical frame, safe area and readable captions.

- **Izin:** project:read, timeline:write, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** preset, width, height, notes

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Buat seperti video YouTube Shorts style."

**Petunjuk:**

Use for "shorts" style requests. The preset never invents footage; it reformats the edit.

### `social.square` (1.0.0)

Format the project for Square social post: vertical frame, safe area and readable captions.

- **Izin:** project:read, timeline:write, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** preset, width, height, notes

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Buat seperti video Square social post."

**Petunjuk:**

Use for "square" style requests. The preset never invents footage; it reformats the edit.

### `social.tiktok` (1.0.0)

Format the project for TikTok style: vertical frame, safe area and readable captions.

- **Izin:** project:read, timeline:write, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** preset, width, height, notes

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Buat seperti video TikTok style."

**Petunjuk:**

Use for "tiktok" style requests. The preset never invents footage; it reformats the edit.

## Kategori: subtitle

### `subtitle.add` (1.0.0)

Add one subtitle cue with start time, end time and text.

- **Izin:** project:read, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** id, start, end

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `text` | string | ya | - | Cue text. |
| `start` | number | ya | - | Start in seconds. |
| `end` | number | ya | - | End in seconds. |
| `language` | string | tidak | "id" | Language code. |

**Contoh perintah:**
- "Tambahkan subtitle "Halo semua" di detik 1 sampai 3."

**Petunjuk:**

Use when the user dictates exact subtitle text and timing.

### `subtitle.automatic` (1.0.0)

Create subtitle cues from a transcript. Accepts transcript segments directly, or calls a configured speech-to-text provider.

- **Izin:** project:read, subtitle:write, ai:network
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** count, source, language

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `language` | string | tidak | "id" | Spoken language code. |
| `mediaUri` | string | tidak | - | Media URI for the provider. Optional when segments are given. |
| `segments` | json | tidak | - | Transcript segments [{start, end, text}] from an on-device recogniser. |
| `maxCharsPerCue` | integer | tidak | 84 | Split long segments into readable cues. |

**Contoh perintah:**
- "Tambahin subtitle otomatis."

**Petunjuk:**

Use when the user asks for automatic subtitles. If there is no provider, ask for the transcript or enable a provider.

### `subtitle.delete` (1.0.0)

Delete one subtitle cue.

- **Izin:** project:read, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** removed

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `cueId` | string | ya | - | Cue id to delete. |

**Contoh perintah:**
- "Hapus subtitle terakhir."

**Petunjuk:**

Use only when the user asks to remove a cue.

### `subtitle.edit` (1.0.0)

Change the text or timing of one subtitle cue.

- **Izin:** project:read, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** id, text, start, end

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `cueId` | string | ya | - | Cue id to change. |
| `text` | string | tidak | - | New text. |
| `start` | number | tidak | - | New start in seconds. |
| `end` | number | tidak | - | New end in seconds. |

**Contoh perintah:**
- "Ubah subtitle pertama jadi "Selamat pagi"."

**Petunjuk:**

Use for corrections. Get the cue id from subtitle.add or subtitle.export output.

### `subtitle.export` (1.0.0)

Convert the subtitle track to SRT or WebVTT text.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** content, count, format

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `format` | enum (srt / vtt) | tidak | "srt" | Output format. |

**Contoh perintah:**
- "Export subtitle ke SRT."

**Petunjuk:**

Use when the user wants the subtitle file. The content is in the artifact; the host writes it.

### `subtitle.import` (1.0.0)

Parse SRT or WebVTT text and replace the subtitle track with it.

- **Izin:** project:read, subtitle:write, media:read
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** count

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `format` | enum (srt / vtt) | ya | - | File format. |
| `content` | string | ya | - | Raw subtitle file text. |
| `language` | string | tidak | "id" | Language code. |

**Contoh perintah:**
- "Import subtitle SRT ini."

**Petunjuk:**

Use when the user provides subtitle file content.

### `subtitle.normalize` (1.0.0)

Clamp cue end times to the project duration and remove overlaps.

- **Izin:** project:read, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles, timeline
- **Output:** fixed

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Rapikan timing subtitle."

**Petunjuk:**

Use when cues overlap or run past the end of the video.

### `subtitle.shift` (1.0.0)

Move every subtitle cue earlier or later by a number of seconds.

- **Izin:** project:read, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** shifted, offset

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `offset` | number | ya | - | Seconds. Negative moves earlier. |

**Contoh perintah:**
- "Subtitle-nya telat, majukan 0.5 detik."

**Petunjuk:**

Use for subtitle sync problems.

### `subtitle.style` (1.0.0)

Change subtitle font size, position, text colour and background.

- **Izin:** project:read, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** updated

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `fontSize` | integer | tidak | - | Font size in pixels. |
| `position` | enum (bottom / center / top) | tidak | - | Vertical position. |
| `color` | string | tidak | - | Text colour, #RRGGBB. |
| `background` | string | tidak | - | Background colour, #RRGGBBAA. |

**Contoh perintah:**
- "Bikin subtitle lebih besar dan di tengah."

**Petunjuk:**

Use for subtitle look requests.

### `subtitle.text_animation` (1.0.0)

Add an entrance animation to all cues or one cue.

- **Izin:** project:read, subtitle:write
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** updated

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `type` | enum (fade / pop / slide / typewriter) | ya | - | Animation. |
| `duration` | number | tidak | 0.3 | Seconds. |
| `direction` | enum (up / down / left / right) | tidak | "up" | Slide direction. |
| `cueId` | string | tidak | - | One cue only. Default: every cue. |

**Contoh perintah:**
- "Bikin teksnya muncul dengan animasi pop."

**Petunjuk:**

Use when the user wants animated captions.

### `subtitle.translate` (1.0.0)

Translate subtitle cues with a configured translation provider, or with a supplied translation map.

- **Izin:** project:read, subtitle:write, ai:network
- **Dependensi:** tidak ada
- **Butuh input:** project, subtitles
- **Output:** translated, language, source

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `targetLanguage` | string | ya | - | Target language code. |
| `translations` | json | tidak | - | Optional map {cueId: text}. Skips the provider when given. |

**Contoh perintah:**
- "Terjemahkan subtitle ke bahasa Inggris."

**Petunjuk:**

Use for "terjemahkan subtitle". Requires a provider unless translations are supplied.

## Kategori: system

### `bridge.capabilities` (1.0.0)

List every registered adapter, its commands, limits and configuration state.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** adapters, commands, configured

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Platform apa saja yang tersedia?"

**Petunjuk:**

Use when the user asks which platforms or providers are connected. Unconfigured adapters are listed with the missing variable names.

### `bridge.explain` (1.0.0)

Say which adapter can run a command, or why none can run it.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** command, reason, adapters, matches

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `command` | enum (text-to-video / image-to-video / video-to-video / text-to-image / image-edit / character-generation / scene-generation / camera-movement / animation / dialogue / voice-generation / voice-conversion / lip-sync / music-generation / sound-effects / speech-to-text / background-removal / image-enhancement / video-enhancement / video-editing / subtitle-generation / export) | ya | - | Universal command kind. |

**Contoh perintah:**
- "Bisa text-to-video tidak?"

**Petunjuk:**

Use before a generation request to check support and configuration.

### `system.history` (1.0.0)

Report how many undo and redo steps are available.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** undo, redo

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Masih bisa undo berapa kali?"

**Petunjuk:**

Use when the user asks about undo history.

### `system.load_project` (1.0.0)

Replace the open project with a saved project file. This needs approval.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** path, name, clips
- **Butuh persetujuan pengguna:** ya

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `path` | path | ya | - | Path of the .aivs.json project file. |

**Contoh perintah:**
- "Buka project aku yang tadi."

**Petunjuk:**

Use only when the user asks to open another project. The current project is replaced.

### `system.project_info` (1.0.0)

Report the project name, duration, revision, frame and policy facts.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline
- **Output:** name, duration, revision, clips, saved

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Status project sekarang?"

**Petunjuk:**

Use for project status questions.

### `system.redo` (1.0.0)

Redo the change that was undone last.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** redone

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Redo."

**Petunjuk:**

Use for "redo", "ulangi lagi".

### `system.save_project` (1.0.0)

Write the project to a JSON file in the workspace. Media files are not moved or deleted.

- **Izin:** project:read, project:save
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** path, name

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `name` | string | tidak | - | Optional project name for the file. |

**Contoh perintah:**
- "Simpan project ini."

**Petunjuk:**

Use for "simpan", "save". This creates or overwrites a project file with the same name.

### `system.undo` (1.0.0)

Undo the last committed change on the timeline or in the project.

- **Izin:** project:read
- **Dependensi:** tidak ada
- **Butuh input:** project
- **Output:** undone

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |

**Contoh perintah:**
- "Undo perubahan terakhir."

**Petunjuk:**

Use for "undo", "batalkan", "kembalikan seperti tadi".

## Kategori: video

### `video.add_clip` (1.0.0)

Place a media asset on the timeline at a start time.

- **Izin:** project:read, timeline:write, media:read
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** id, start, duration

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `assetId` | string | ya | - | Asset id already imported in the project. |
| `start` | number | tidak | 0 | Timeline start in seconds. |
| `duration` | number | tidak | - | Length in seconds. Default: the rest of the asset. |
| `inPoint` | number | tidak | 0 | Offset inside the asset. |
| `trackId` | trackRef | tidak | - | Target track. |

**Contoh perintah:**
- "Tambah klip ini ke timeline."

**Petunjuk:**

Use when the user imports or inserts media. The asset must be registered first.

### `video.blur` (1.0.0)

Apply a gaussian blur to a clip. Radius is in pixels relative to a 1080p frame.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** effect

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `radius` | number | tidak | 12 | Blur radius, 1 - 100. |

**Contoh perintah:**
- "Blur backgroundnya."

**Petunjuk:**

Use for "blur", "buram".

### `video.brightness` (1.0.0)

Change the brightness of a clip. Mode "delta" adds to the current value, mode "set" replaces it.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clips, property

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipIds` | clipRefList | tidak | - | Clip ids. Default: every video clip. |
| `value` | number | ya | - | Delta or absolute value in -1 .. 1. |
| `mode` | enum (delta / set) | tidak | "delta" | delta (default) or set. |
| `limit` | number | tidak | 1 | Maximum absolute value after the change. Default 1. |

**Contoh perintah:**
- "Naikin brightness tapi jangan terlalu terang."

**Petunjuk:**

Use for "brightness" requests, including "naikin/turunin". Respect the user's limit.

### `video.cinematic_edit` (1.0.0)

Apply a cinematic look: film grade, vignette, film grain, soft crossfades, 24 fps and optional letterbox.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** preset, affected, notes

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `intensity` | number | tidak | 0.8 | 0 - 1 strength. |
| `letterbox` | boolean | tidak | false | Add a 2.39:1 letterbox overlay. |

**Contoh perintah:**
- "Bikin video ini lebih cinematic."

**Petunjuk:**

Use for "cinematic", "film look", "sinematik". This changes colour, effects, transitions and fps.

### `video.clip_delete` (1.0.0)

Delete a clip from the timeline. This needs user approval.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** trackId, name
- **Butuh persetujuan pengguna:** ya

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |

**Contoh perintah:**
- "Hapus klip ini."

**Petunjuk:**

Use only when the user asks to delete a clip. Media files are never deleted, only the timeline clip.

### `video.close_gaps` (1.0.0)

Remove empty spaces between clips on one track or on all tracks.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** moved

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `trackId` | trackRef | tidak | - | Track to close. Default: every track. |

**Contoh perintah:**
- "Rapatkan klipnya."

**Petunjuk:**

Use for "rapatkan", "hilangkan celah".

### `video.color_grade` (1.0.0)

Adjust brightness, contrast, saturation, temperature, exposure and gamma, or apply a style preset.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clips, preset

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipIds` | clipRefList | tidak | - | Clip ids. Default: every video clip. |
| `preset` | enum (teal-orange / warm / cool / vintage / bw / reset) | tidak | - | Optional style preset, applied before the manual values. |
| `brightness` | number | tidak | - | -1 to 1. |
| `contrast` | number | tidak | - | -1 to 1. |
| `saturation` | number | tidak | - | -1 to 1. |
| `temperature` | number | tidak | - | -1 (cool) to 1 (warm). |
| `exposure` | number | tidak | - | -1 to 1. |
| `gamma` | number | tidak | - | 0.5 to 3. |

**Contoh perintah:**
- "Buat warnanya lebih cinematic."

**Petunjuk:**

Use for colour questions. "reset" returns the grade to neutral.

### `video.contrast` (1.0.0)

Change the contrast of a clip. Mode "delta" adds to the current value, mode "set" replaces it.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clips, property

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipIds` | clipRefList | tidak | - | Clip ids. Default: every video clip. |
| `value` | number | ya | - | Delta or absolute value in -1 .. 1. |
| `mode` | enum (delta / set) | tidak | "delta" | delta (default) or set. |
| `limit` | number | tidak | 1 | Maximum absolute value after the change. Default 1. |

**Contoh perintah:**
- "Naikin contrast tapi jangan terlalu banyak."

**Petunjuk:**

Use for "contrast" requests, including "naikin/turunin". Respect the user's limit.

### `video.crop` (1.0.0)

Crop the visible area of a clip. Fractions are relative to the frame (0 - 0.45).

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** crop

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `top` | number | tidak | 0 | Crop from the top, 0 - 0.45. |
| `right` | number | tidak | 0 | Crop from the right, 0 - 0.45. |
| `bottom` | number | tidak | 0 | Crop from the bottom, 0 - 0.45. |
| `left` | number | tidak | 0 | Crop from the left, 0 - 0.45. |

**Contoh perintah:**
- "Crop sedikit bagian atas."

**Petunjuk:**

Use for "crop", "pangkas bingkai". Values are fractions of the frame, not pixels.

### `video.duplicate_clip` (1.0.0)

Copy a clip and place the copy after it.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** id, start

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `offset` | number | tidak | 0 | Gap before the copy in seconds. |

**Contoh perintah:**
- "Duplikat klip ini."

**Petunjuk:**

Use for "duplikat", "copy klip".

### `video.effect` (1.0.0)

Add a named visual effect (vignette, film grain, glitch, VHS, glow, light leak, shake, letterbox).

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** type, intensity

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `type` | enum (vignette / film-grain / glitch / vhs / glow / light-leak / shake / letterbox / chromatic-aberration) | ya | - | Effect name. |
| `intensity` | number | tidak | 0.5 | 0 - 1. |

**Contoh perintah:**
- "Kasih efek VHS."

**Petunjuk:**

Use when the user names a visual effect. The renderer implements each effect.

### `video.flip` (1.0.0)

Mirror a clip horizontally or vertically.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** flipH, flipV

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `axis` | enum (horizontal / vertical) | tidak | "horizontal" | Mirror axis. |

**Contoh perintah:**
- "Mirror videonya."

**Petunjuk:**

Use for "mirror", "flip", "cermin".

### `video.keyframe` (1.0.0)

Add an animation keyframe for a property at a time inside the clip.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** keyframe, count

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `property` | enum (opacity / scale / positionX / positionY / rotation / volume / brightness) | ya | - | Animated property. |
| `time` | number | ya | - | Seconds from the clip start. |
| `value` | number | ya | - | Target value. |
| `easing` | enum (linear / ease-in / ease-out / ease-in-out) | tidak | "ease-in-out" | Interpolation. |

**Contoh perintah:**
- "Zoom in perlahan."

**Petunjuk:**

Use for "animasikan", "zoom", "fade", "gerakkan". Time is relative to the clip.

### `video.mask` (1.0.0)

Add a shape mask to a clip for selective effects.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** mask

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `type` | enum (rectangle / ellipse / linear) | tidak | "rectangle" | Mask shape. |
| `feather` | number | tidak | 0.1 | Edge softness, 0 - 1. |
| `inverted` | boolean | tidak | false | Invert the mask. |
| `x` | number | tidak | 0.1 | Left, 0 - 1. |
| `y` | number | tidak | 0.1 | Top, 0 - 1. |
| `width` | number | tidak | 0.8 | Width, 0 - 1. |
| `height` | number | tidak | 0.8 | Height, 0 - 1. |

**Contoh perintah:**
- "Buat mask oval di tengah."

**Petunjuk:**

Use for "mask", "masking". The renderer applies the mask.

### `video.merge` (1.0.0)

Merge two touching clips that use the same asset and speed into one clip.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, duration

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `firstClipId` | clipRef | ya | - | The earlier clip. |
| `secondClipId` | clipRef | ya | - | The later clip, touching the first. |

**Contoh perintah:**
- "Gabungkan dua klip ini."

**Petunjuk:**

Only works when the clips touch each other and share the same asset and speed.

### `video.move_clip` (1.0.0)

Move a clip to a new start time on its track.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, start

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `start` | number | ya | - | New start in seconds. |

**Contoh perintah:**
- "Geser klip ke detik 10."

**Petunjuk:**

Use for "geser", "pindah klip", "move".

### `video.resize` (1.0.0)

Change the project frame size and aspect ratio with a standard preset.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** width, height, aspectRatio

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `preset` | enum (9:16 / 16:9 / 1:1 / 4:5) | ya | - | Frame preset. |

**Contoh perintah:**
- "Ubah ke ukuran TikTok."

**Petunjuk:**

Use for "ubah ukuran", "resize", "buat vertikal".

### `video.reverse` (1.0.0)

Play a clip backwards.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** reversed

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |

**Contoh perintah:**
- "Balik videonya."

**Petunjuk:**

Use for "reverse", "balik arah", "putar mundur".

### `video.rotate` (1.0.0)

Rotate a clip clockwise by a number of degrees.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** rotation

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `degrees` | number | ya | - | Degrees to add, clockwise. |

**Contoh perintah:**
- "Putar 90 derajat."

**Petunjuk:**

Use for "putar", "rotate". Positive values rotate clockwise.

### `video.saturation` (1.0.0)

Change the saturation of a clip. Mode "delta" adds to the current value, mode "set" replaces it.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clips, property

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipIds` | clipRefList | tidak | - | Clip ids. Default: every video clip. |
| `value` | number | ya | - | Delta or absolute value in -1 .. 1. |
| `mode` | enum (delta / set) | tidak | "delta" | delta (default) or set. |
| `limit` | number | tidak | 1 | Maximum absolute value after the change. Default 1. |

**Contoh perintah:**
- "Naikin saturation tapi jangan terlalu banyak."

**Petunjuk:**

Use for "saturation" requests, including "naikin/turunin". Respect the user's limit.

### `video.sharpen` (1.0.0)

Sharpen a soft clip.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** effect, amount

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `amount` | number | tidak | 0.4 | Sharpen strength, 0 - 1. |

**Contoh perintah:**
- "Bikin lebih tajam."

**Petunjuk:**

Use for "tajam", "sharpen", "nambah detail".

### `video.slow_motion` (1.0.0)

Slow a clip down and keep the audio pitch natural.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, speed, duration

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `speed` | number | tidak | 0.5 | Target speed, 0.1 - 0.9. |
| `preservePitch` | boolean | tidak | true | Keep the audio pitch natural. |

**Contoh perintah:**
- "Kasih efek slowmo di bagian ini."

**Petunjuk:**

Use for "slowmo", "slomo", "perlambat". Values above 0.9 are not slow motion; use video.speed instead.

### `video.speed` (1.0.0)

Set playback speed from 0.1x to 8x. The clip keeps its start and source range.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** speed, duration, previousDuration

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `speed` | number | ya | - | Playback rate, 0.1 - 8. |

**Contoh perintah:**
- "Percepat dua kali."

**Petunjuk:**

Use for "percepat", "perlambat", "speed". Pitch is preserved by default.

### `video.split` (1.0.0)

Split one clip into two clips at an absolute timeline time.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** leftId, rightId, at

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `at` | number | ya | - | Absolute timeline time for the cut, in seconds. |

**Contoh perintah:**
- "Potong di detik 5."

**Petunjuk:**

Use when the user wants one clip cut into two at a time point.

### `video.transition` (1.0.0)

Set the incoming or outgoing transition of a clip.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** edge, transition

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `edge` | enum (in / out) | tidak | "in" | Which side of the clip. |
| `type` | enum (crossfade / fade-to-black / dip-to-white / wipe-left / wipe-right / zoom / slide-up / dissolve) | ya | - | Transition style. |
| `duration` | number | ya | - | Seconds, max 5 and max one third of the clip. |
| `easing` | enum (linear / ease-in / ease-out / ease-in-out) | tidak | "ease-in-out" | Curve. |

**Contoh perintah:**
- "Bikin transisinya lebih halus."

**Petunjuk:**

Use for "transisi", "transition". Longer duration and crossfade read as smoother.

### `video.trim` (1.0.0)

Shorten a clip from its start or its end by a number of seconds, or set the edge to an absolute time.

- **Izin:** project:read, timeline:write
- **Dependensi:** tidak ada
- **Butuh input:** project, timeline, clips
- **Output:** clipId, trimmed, start, duration

| Parameter | Tipe | Wajib | Default | Keterangan |
| --- | --- | --- | --- | --- |
| `clipId` | clipRef | tidak | - | Clip id. Default: the only clip, or the selected clip. |
| `edge` | enum (start / end) | ya | - | Which edge to trim. "start" removes the beginning, "end" removes the tail. |
| `amount` | number | ya | - | Seconds to remove (delta mode) or absolute timeline time (set mode). |
| `mode` | enum (delta / set) | tidak | "delta" | delta: amount is relative, set: amount is the new edge time. |

**Contoh perintah:**
- "Potong bagian awal sedikit."
- "Trim the end by 2 seconds"

**Petunjuk:**

Use for "potong awal/akhir", "trim", "shorten". A clip must stay at least 0.05 seconds long.
