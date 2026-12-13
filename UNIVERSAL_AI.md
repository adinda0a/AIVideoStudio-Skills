# Universal AI — Main Entry Point

This file is the primary gateway for any AI system that studies or integrates
the Universal AI Skills system. Read this file first. Then follow the linked
documents and source files.

Canonical source commit: `7f4dcabc7732ae4ef8e8ebd17f50f6bcee2759a4`
Source branch: `freebuff/2690c465dd02a5ff7a3efa67`

---

## A. Introduction

Universal AI is a modular AI Skill system for the AIVideoStudio application and
for portable reuse across AI coding agents. It owns and changes a **project
model** (timeline, clips, color, effects, subtitles, beats) and **film
production documents** (story, script, characters, storyboard,
cinematography, audio). It does not render video. Rendering happens in the
Android application.

Purpose:

- Let many AI agents discover, validate, install, version, and use reusable
  Skills.
- Let a user give natural language commands in English or Indonesian.
- Verify every change against real project state and roll back on failure.
- Bridge AI provider calls through a platform-neutral adapter layer.

Main capabilities (implemented and tested unless noted):

- Skill registry, loader, validator, dependency, permission, engine,
  verification, journal, versioning.
- Natural language understanding (Indonesian + English, abbreviations,
  typos, mixed commands, follow-up context, clarification).
- 87 built-in Skills across 7 categories (see Skill Catalog).
- Beat detection from PCM samples.
- Film studio pipeline: story → script → storyboard → cinematography →
  audio → quality.
- Universal integration bridge (mock-tested; real providers not tested).
- Universal Skills packaging, discovery, installation, and agent fallback.

Intended use:

- Inside AIVideoStudio (web console, CLI, Android app).
- As portable Skill packages in other projects and AI agents.
- As a reference for building a similar Skill system.

---

## B. System Architecture

### Universal Skill Format

A Universal Skill is a portable package. It contains metadata, AI
instructions, and an optional runtime contract. It does not contain executable
TypeScript or Kotlin by default. See `docs/skill-format.md`.

Package layout:

```text
my-skill/
  skill.json          # or manifest.json
  SKILL.md            # optional, with YAML frontmatter
  src/                # optional runtime files
```

### SKILL.md instructions

- Root `SKILL.md` is the entry point. It points to the main Skill.
- `skills/universal-ai-skills/SKILL.md` holds the canonical instructions.
- YAML frontmatter holds `name` and `description`.
- The body holds the instructions. Markdown files are instructions only.

### Skill manifests

- `skills/universal-ai-skills/skill.json` holds the manifest for the main
  Skill (id `universal-ai-skills`, version `1.0.0`).
- Manifest fields: id, name, version, description, compatibility,
  instructions, input, output, dependencies, requiredCapabilities,
  permissions, examples, documentation, runtime, files, integrity.
- Validation: `validateUniversalManifest(manifest)` or
  `UniversalSkillLoader.validate(manifest)`.

### Skill Loader

- Module: `src/universal/loader.ts` (`UniversalSkillLoader`).
- `load(path)` for one package, `loadRepository(dir)` for a folder.
- `validate(manifest)` returns field issues.
- `checkCompatibility(manifest)` checks host agents and capabilities.
- Convenience aliases: `SkillLoader`, `UniversalLoader`, `PortableSkillLoader`.

### Skill Registry

- Module: `src/universal/registry.ts` (`UniversalSkillRegistry`).
- `search(query, limit)` returns scored matches.
- `discover(query, filter)` returns manifests by query or filter.
- `list({ category, tag, permission })` filters manifests.
- `get(id, range)` returns the best matching version.
- `require(id, range)` throws when the Skill is missing.
- Aliases: `SkillRegistry`, `SkillDiscovery`, `UniversalSkillDiscovery`.

### Discovery

Discovery combines loader + registry. `discoverSkills(registry, query)` in
`src/universal/index.ts` returns `registry.discover(query)` or
`registry.list()`.

### Workspace Installer

- Module: `src/universal/installer.ts` (`WorkspaceInstaller`).
- `preview(source, workspace, options)` writes nothing.
- `install(source, workspace, { approved: true })` requires approval.
- `previewUpdate(installed, candidate)` and `update(...)` for updates.
- `uninstall(id, workspace, { approved: true })` for removal.
- Rollback on failure when a backup exists.
- Aliases: `SkillInstaller`, `Installer`, `PortableInstaller`.

### Agent Compatibility Layer

- Module: `src/universal/compatibility.ts` (`AgentCompatibilityLayer`).
- `fallback(skill)` returns one plain Markdown instruction file.
- `convert(skill, agentId)` uses a registered adapter, or falls back.
- `listAgents()` lists adapters.
- Only generic adapters are verified. Vendor-specific adapters must set
  `verified` honestly.
- Aliases: `AgentCompatibility`, `CompatibilityLayer`, `AgentAdapterRegistry`.

### Version Management

- Module: `src/universal/versioning.ts` (`UniversalVersionManager`).
- `check(current, available)`, `compatibility(current, range)`,
  `satisfies(version, range)`.
- Semantic versions. Aliases: `VersionManager`, `SkillVersionManager`,
  `UpdateManager`.

### Dependency Management

- Module: `src/universal/dependencies.ts` (`UniversalDependencyResolver`).
- `resolve()` and `assertResolvable(id)` report missing skills,
  capabilities, and packages.
- Aliases: `DependencyResolver`, `UniversalDependencyManager`.

### Permission Management

- Module: `src/universal/permissions.ts` (`UniversalPermissionManager`).
- `check(required)` and `assert(required, skillId)`.
- Aliases: `PermissionManager`, `UniversalPermissionService`.

### Security

- Module: `src/universal/security.ts`: path validation and secret scanning.

---

## C. Skill Catalog

Built-in Skills: **87**, grouped into 7 categories by the registry.

| Category | Count | Examples |
| --- | --- | --- |
| ai | 10 | `ai.image_generate`, `ai.video_generate`, `ai.scene_detect` |
| analysis | 6 | `analysis.video_summary`, `analysis.edit_suggestions` |
| audio | 12 | `audio.beat_detect`, `audio.duck_music`, `audio.fade_in` |
| social | 5 | `social.tiktok`, `social.reels`, `social.shorts` |
| subtitle | 11 | `subtitle.srt_import`, `subtitle.translate` |
| system | 8 | `system.save`, `system.export`, `bridge.capabilities` |
| video | 26 | `video.trim`, `video.split`, `video.speed` |

Note: bridge, film, and studio Skills are distributed across the categories
above (for example `bridge.*` under system/ai, `film.*` under ai/analysis).
The full auto-generated catalog is at `docs/skill-catalog.md`.

Additional Skill packages (Universal Skills, not built-in video Skills):

- `skills/universal-ai-skills/` — main portable Skill (id `universal-ai-skills`,
  version `1.0.0`).
- `examples/aivideostudio-universal/` — example integration.
- `examples/generic-docs-tool/` — example portable Skill.
- `examples/generic-data-pipeline/` — example data pipeline Skill
  (`data.csv.profile`).

Links:

- `docs/skill-catalog.md` — auto-generated catalog
  (`npm run docs:skills`).
- `src/skills/index.ts` — built-in Skill collection.
- `src/skills/*.ts` — Skill definitions by area.

---

## D. How Universal AI Works

Verified workflow (implemented in `src/core/engine.ts`):

1. Natural language instruction (ID or EN).
2. NLU: normalize → entity → intent score → resolver; clarify if ambiguous.
3. Find Skill (version match).
4. Validate parameters.
5. Check dependencies and host capabilities.
6. Check permissions.
7. Check approval (`requiresApproval`, `project:delete`).
8. Clone project → draft.
9. Run Skill on draft (or direct action for undo/redo/save/load).
10. Detect real changes (fingerprint).
11. Commit draft (revision +1) or mark direct action.
12. Verify on project after commit.
13. On failure → rollback; on success → `ExecutionRecord`.
14. Write journal.

`dryRun` runs the Skill without saving changes.
`executePlan(steps)` runs steps in order and stops at first failure.

Implemented and tested:

- Registry, loader, validator, dependency, permission, engine, verification,
  journal, versioning.
- NLU Indonesian/English, abbreviations, typos, mixed commands, context,
  clarification.
- 87 built-in Skills on model/documents.
- Beat detection from PCM samples.
- Film studio pipeline.
- Universal Skills: loader, registry, installer, dependency, permission,
  version, fallback (mock-tested).

---

## E. Runtime Architecture

Distinguish these layers:

- **Markdown-based AI instructions**: `SKILL.md` files. Instructions only.
  They do not run code.
- **Skill manifests**: `skill.json` / `manifest.json`. Metadata, dependencies,
  permissions, runtime contract. The loader validates but does not execute
  runtime.
- **TypeScript implementation**: `src/` modules. Built with `tsc` to `dist/`.
  Node >= 20.
- **Application runtime**: AIVideoStudio manager, editor, NLU, engine, journal.
  Serves web console, CLI, and Android via JSON API.
- **External AI providers**: HTTP endpoints for image/video generation, TTS,
  STT, music, enhancement, scene detection, tracking. Registered via
  adapters. Require API keys from environment.
- **API credentials**: read from environment only. Redacted in logs. Never
  written to files.
- **Platform-specific adapters**: `src/bridge/`. Vendor presets in
  `adapters/presets.ts`, inactive until env is set.

Reading `SKILL.md` does not automatically execute application code. A host
program must call the runtime. The host must check permissions and ask for
approval for sensitive actions.

---

## F. AI Compatibility

Different AI systems can study and integrate Universal AI:

- **AI assistants that support Skills**: read `SKILL.md` with YAML frontmatter
  (`name`, `description`), then follow the body.
- **AI coding agents**: use `src/universal/` modules directly; load manifests,
  discover Skills, validate, install with approval.
- **Markdown-based AI systems**: use the generic fallback
  (`AgentCompatibilityLayer.fallback`) which produces a plain instruction
  file.
- **Custom AI agent implementations**: register adapters with
  `registerAdapter`; set `verified` honestly.

Generic integration guidance (no vendor-specific native support is claimed as
verified):

1. Read `UNIVERSAL_AI.md`.
2. Read root `SKILL.md`, then `skills/universal-ai-skills/SKILL.md`.
3. Read the manifest `skills/universal-ai-skills/skill.json`.
4. Read `docs/skill-catalog.md` and `docs/skill-format.md`.
5. Inspect `src/universal/` and `src/skills/`.
6. Run build and tests before claiming anything works.

---

## G. Limitations

Classified per the accuracy rules:

1. **Implemented and tested**: registry, loader, validator, dependency,
   permission, engine, verification, journal, versioning, NLU, 87 built-in
   Skills on model/documents, beat detection, film studio pipeline, Universal
   Skills loader/registry/installer/fallback (mock).

2. **Implemented but not tested against real external services**: universal
   adapter bridge (registry, matching, auth, retry, normalizer, error) —
   tested with mocks only. Adapter provider presets (video, image, TTS, STT,
   music, Meta Muse Image) — configured but inactive until env is set.

3. **Requires runtime integration**: Android rendering (Media3 Transformer,
   MediaCodec, OpenGL ES), Kotlin clients (`android/`), export, sync. Not
   compiled (no JDK/Android SDK in this repo).

4. **Requires external credentials**: AI image/video/enhancement/scene/
   tracking/TTS/STT/music providers. Without provider keys, calls fail with
   `PROVIDER_UNAVAILABLE`.

5. **Planned or not implemented**: renderer (no video rendering in this
   repo), async job polling, LLM-based NLU (current NLU is rule-based),
   vendor-specific verified adapters.

Known incomplete functionality:

- `ai.*` Skills need a configured provider + API key.
- Film scene generation needs a configured adapter.
- Job asynchronous calls are recorded; polling is not implemented.
- Story and dialogue use deterministic templates, not a language model.

---

## H. Integration Guide

How another project can integrate:

1. **Inspect**: clone or copy the repository. Read `UNIVERSAL_AI.md`,
   `README.md`, `SKILL.md`.
2. **Install or copy Skills**: copy `skills/universal-ai-skills/` into the
   target project, or use `WorkspaceInstaller.preview()` then `install()`
   with `approved: true`.
3. **Load manifests**: `new UniversalSkillLoader().load(path)` or
   `loadRepository(dir)`.
4. **Discover Skills**: `new UniversalSkillRegistry()` then `search()`,
   `discover()`, `list()`, `get()`.
5. **Validate dependencies and permissions**:
   `UniversalDependencyResolver.resolve()` and
   `UniversalPermissionManager.check(required)`.
6. **Connect an application runtime**: implement host capabilities, provide
   environment credentials, call engine APIs. See `docs/android-integration.md`.
7. **Test integration**: run `npm run build` and `npm test`; verify the agent
   can state Skill `name`, `version`, and one step from the body.

---

## Documentation map

- `UNIVERSAL_AI.md` — this file (main entry point).
- `README.md` — project homepage.
- `SKILL.md` — root Skill entry point.
- `skills/universal-ai-skills/SKILL.md` — canonical instructions.
- `skills/universal-ai-skills/skill.json` — main manifest.
- `docs/universal-ai-quick-start.md` — AI quick-start.
- `docs/universal-skills.md` — Universal Skills overview.
- `docs/using-skill-md.md` — using SKILL.md in other AI tools.
- `docs/skill-format.md` — package layout and manifest fields.
- `docs/agent-compatibility.md` — generic adapter and fallback.
- `docs/installation-guide.md` — preview, install, update, uninstall.
- `docs/version-management.md` — semantic versioning.
- `docs/architecture.md` — system architecture.
- `docs/api.md` — JSON API.
- `docs/nlu.md` — natural language understanding.
- `docs/bridge.md` — universal integration bridge.
- `docs/film-production.md` — film studio.
- `docs/security.md` — security and verification.
- `docs/skill-authoring.md` — creating new Skills.
- `docs/android-integration.md` — Android integration.
- `docs/ai-providers.md` — AI providers.
- `docs/testing.md` — testing.
- `docs/skill-catalog.md` — auto-generated 87-Skill catalog.
- `examples/` — example integrations.
- `src/universal/` — Universal Skills implementation.
- `src/skills/` — built-in Skill definitions.
- `tests/` — test suite.

---

## Quick facts

- Node: >= 20.
- Build: `npm run build` (tsc).
- Test: `npm test` (build + node:test).
- Server: `npm run server` (http://localhost:3000).
- CLI: `npm run cli -- "..."`.
- Catalog: `npm run docs:skills`.
- Secrets: environment only; never in files or logs.