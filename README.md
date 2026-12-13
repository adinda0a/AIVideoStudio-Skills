# AIVideoStudio-Skills — Universal AI Skills System

**Universal AI** is a modular AI Skill system for the AIVideoStudio application
and for portable reuse across AI coding agents. It owns and changes a
**project model** (timeline, clips, color, effects, subtitles, beats) and
**film production documents** (story, script, characters, storyboard,
cinematography, audio). It does not render video. Rendering happens in the
Android application.

Primary entry point: [`UNIVERSAL_AI.md`](UNIVERSAL_AI.md).  
Skill entry point: [`SKILL.md`](SKILL.md) →
[`skills/universal-ai-skills/SKILL.md`](skills/universal-ai-skills/SKILL.md).

## Main features

- Skill registry, loader, validator, dependency, permission, engine,
  verification, journal, versioning.
- Natural language understanding: Indonesian + English, abbreviations, typos,
  mixed commands, follow-up context, clarification.
- 87 built-in Skills in 7 categories (AI, analysis, audio, social, subtitle,
  system, video).
- Beat detection from PCM samples.
- Film studio pipeline: story → script → storyboard → cinematography →
  audio → quality.
- Universal integration bridge (mock-tested; real providers not tested).
- Universal Skills packaging, discovery, installation, and agent fallback.

## Navigation

- [Universal AI main entry point](UNIVERSAL_AI.md)
- [AI quick-start](docs/universal-ai-quick-start.md)
- [Root SKILL.md](SKILL.md)
- [Main package SKILL.md](skills/universal-ai-skills/SKILL.md)
- [Skill catalog (87 Skills)](docs/skill-catalog.md)
- [Architecture](docs/architecture.md)
- [Examples](examples/)
- [Universal Skills overview](docs/universal-skills.md)
- [Using SKILL.md in other AI tools](docs/using-skill-md.md)

## Installation

```bash
npm install
npm run build
npm test                 # build + tests
npm run server           # http://localhost:3000 (web console + JSON API)
npm run cli -- "bikin video ini lebih cinematic"
npm run cli -- --list
```

## Quick start

1. Read [`UNIVERSAL_AI.md`](UNIVERSAL_AI.md).
2. Read [`SKILL.md`](SKILL.md), then
   [`skills/universal-ai-skills/SKILL.md`](skills/universal-ai-skills/SKILL.md).
3. Read the manifest
   [`skills/universal-ai-skills/skill.json`](skills/universal-ai-skills/skill.json).
4. Browse [`docs/skill-catalog.md`](docs/skill-catalog.md).
5. Inspect `src/universal/` and `src/skills/`.
6. Run `npm run build` and `npm test`.

## Status

| Area | Status |
| --- | --- |
| Skill registry, loader, validator, dependency, permission, engine, verification, journal, version | Works and tested |
| NLU Indonesian/English, abbreviations, typos, mixed commands, context, clarification | Works and tested |
| 87 built-in Skills (video, audio, subtitle, social, analysis, system, bridge, film) | Works on model/documents; tested |
| Beat detection from PCM samples | Works and tested (energy algorithm); needs PCM from Android |
| AI image/video/enhancement/scene/tracking | Code and flow ready; needs provider + API key; fails with `PROVIDER_UNAVAILABLE` without provider |
| Universal adapter bridge (registry, matching, auth, retry, normalizer, verification) | Works and tested with mocks |
| Real provider adapters (video, image, TTS, STT, music, Meta Muse Image) | Configured; inactive until env is set; not tested against real vendors |
| Film studio: story → script → storyboard → cinematography → audio → quality | Works and tested |
| Film scene generation | Real code via bridge; needs configured adapter |
| Media3 rendering, GPU effects, video assembly, audio mix | Not in this repo; see `docs/android-integration.md` |
| Kotlin integration (renderer, sync, import, export, film VM) | Code in `android/`; not compiled (no JDK/Android SDK) |

Tests: **136 tests pass** (`npm test`), covering timeline, engine,
verification, rollback, permissions, approval, undo/redo, save/load, NLU,
beat detection, subtitle SRT/VTT, fake AI providers, bridge (registry,
matching, auth, retry, normalizer, error), film (story, script, storyboard,
camera, characters, audio, pipeline, quality), API, Android contracts, and
Universal Skills (loader, registry, installer, dependency, permission,
version, fallback).

## Runtime requirements

- Node >= 20.
- TypeScript build via `tsc`.
- External AI providers need API keys in environment variables.
- Android rendering needs Media3/Android SDK (separate).
- No video rendering in this repository.

## Architecture (short)

```
User command (ID/EN)
        │
        ▼
NLU: normalize → entity → intent score → resolver ──► clarify if ambiguous
        │
        ▼
SkillExecutionEngine
  validate skill + version + parameters
  check dependencies (skill + host capabilities)
  check permissions and approval
  run skill on DRAFT project
        │
        ▼
Verify result on real state ── fail? → auto rollback
        │
        ▼
EditorService: commit + revision + history (undo/redo) + save JSON
        │
        ▼
Journal (JSONL) + ExecutionRecord (status, verification, error)

AI providers ◄── Universal Bridge (adapter, matching, auth, retry,
Film studio ◄──  normalizer, verification) ◄── universal commands
```

## Repository structure

```
src/
  core/        registry, loader, validator, dependency, permission, engine,
               verification, journal, version, error
  timeline/    project model + real operations (trim, split, merge, speed, ...)
  audio/       beat detection from PCM, fade, noise reduction, ducking
  subtitle/    SRT/VTT parser + subtitle operations
  nlu/         normalization, entities, intent lexicon, resolver, context
  skills/      87 built-in Skills (video, audio, subtitle, social, ai, system,
               bridge, film)
  bridge/      adapter registry/loader/manager, capability matching, auth,
               translator, normalizer, retry, provider presets
  film/        story, script, storyboard, cinematography, characters,
               animation, audio, tokusatsu, scene generation, pipeline
  editor/      EditorService: project, history, save/load
  api/         JSON protocol + web console
  manager.ts   AIVideoStudioSkills facade
  server.ts    HTTP server
  cli.ts       command line client
  universal/   Universal Skills (loader, registry, installer, compatibility,
               dependencies, permissions, versioning, security)
tests/         unit + integration tests (node:test)
android/       Kotlin client + Media3/Room/SAF/film integration scenes
docs/          architecture, API, NLU, bridge, film, security, integration,
               catalog
examples/      example integrations
```

## Documentation

- [Architecture](docs/architecture.md)
- [JSON API](docs/api.md)
- [Language understanding](docs/nlu.md)
- [Universal integration bridge](docs/bridge.md)
- [Film production studio](docs/film-production.md)
- [Security and verification](docs/security.md)
- [Creating a new Skill](docs/skill-authoring.md)
- [Android integration](docs/android-integration.md)
- [AI providers](docs/ai-providers.md)
- [Testing](docs/testing.md)
- [87-Skill catalog](docs/skill-catalog.md) (auto-generated: `npm run docs:skills`)
- [Universal Skills](docs/universal-skills.md)
- [Using SKILL.md in other AI tools](docs/using-skill-md.md)
- [Phase 7 report](docs/phase7-report.md)

## SKILL.md

Entry point: [`SKILL.md`](SKILL.md). It points to the main Skill at
[`skills/universal-ai-skills/SKILL.md`](skills/universal-ai-skills/SKILL.md).
Any AI tool that reads Markdown can use these files. See
[Using SKILL.md](docs/using-skill-md.md).

## Security

- Every command is validated before execution.
- Default permissions: editing allowed; deleting projects and paid AI not
  allowed.
- Destructive Skills require user approval.
- Failed verification rolls back changes; the project is not damaged.
- No user files are deleted. Deleting a clip removes only the timeline entry.
- Every execution is recorded in the journal.
- Provider keys are read from environment only, never written to files or
  logs, and redacted.

## External integration needs

1. **Android renderer**: Media3 Transformer 1.5.1 + MediaCodec + OpenGL ES to
   apply timeline, effects, transitions, masking.
2. **AI providers**: JSON endpoints for image/video generation, TTS, STT,
   music, enhancement, scene detection, tracking, ASR, translation.
   Register via adapters (`docs/bridge.md`).
3. **PCM audio**: Media3/MediaCodec extracts samples for `audio.beat_detect`.
4. **Media storage**: Storage Access Framework to select and read files.

See [docs/android-integration.md](docs/android-integration.md) for how to
connect everything.

## Known limitations

- No video rendering in this repository.
- Real AI providers not tested against live services (need API keys).
- Android code not compiled (no JDK/Android SDK).
- Vendor-specific agent adapters not verified (generic fallback only).
- Async jobs recorded; polling not implemented.
- Story/dialogue use deterministic templates, not a language model.