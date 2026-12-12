---
name: universal-ai-skills
description: Discover, validate, install, version, and use portable AI Skills across coding agents, using the real loader, registry, installer, and compatibility layer in this repository.
---

# Universal AI Skills

You are working with a portable AI Skill system. A Skill is a small package with
metadata (`skill.json` or `manifest.json`) and AI instructions (`SKILL.md`). You
read the package and act on it. You do not run its runtime by default.

This Skill is a consumer of the real modules in `src/universal/`. Use them.
Do not invent APIs. If a module does not exist, say so and stop.

## 1. Understand the request

- Accept English and Indonesian. Example: "cari skill untuk merangkum dokumen"
  and "find a skill that summarizes documents" mean the same thing.
- Accept abbreviations and small spelling mistakes. "rangkum dok" means
  "ringkas dokumen". Map the user's words to Skill ids, names, tags, and
  example utterances.
- If the request is unclear, ask one short question. Do not guess.
- If the request has two possible Skills, show both and ask which one.

## 2. Find the right Skill

Use the real registry (`UniversalSkillRegistry` in `src/universal/registry.ts`):

- `registry.search(query, limit)` returns scored matches.
- `registry.discover(query, filter)` returns manifests by query or filter.
- `registry.list({ category, tag, permission })` filters manifests.
- `registry.get(id, range)` returns the best matching version.
- `registry.require(id, range)` throws when the Skill is missing.

To load packages from disk, use `UniversalSkillLoader`:
`loader.load(path)` for one package, `loader.loadRepository(dir)` for a folder.

Report what you found with the real id, name, and version. Never make up an id.

## 3. Check before you use

Read the manifest and check:

- **Manifest**: `validateUniversalManifest(manifest)` returns field issues.
  Reject a package that has hard errors.
- **Version**: `UniversalVersionManager.compatibility(current, range)` and
  `satisfies(version, range)` confirm the range. Use semantic versions.
- **Dependencies**: `UniversalDependencyResolver` with `resolve()` and
  `assertResolvable(id)` reports missing skills, capabilities, and packages.
  Stop if something required is missing.
- **Permissions**: `UniversalPermissionManager.check(required)` and
  `assert(required, skillId)` confirm grants. Do not bypass a missing grant.

Use `loader.checkCompatibility(manifest)` when the host declares agents or
capabilities. Show warnings as warnings, and errors as errors.

## 4. Install only with approval

Use `WorkspaceInstaller` (`src/universal/installer.ts`):

1. Call `preview(source, workspace, options)` first. It writes nothing.
2. Show the files, conflicts, and method to the user.
3. Ask for explicit approval. Sensitive actions need `approved: true`.
4. Only then call `install(...)`. Without approval it throws `APPROVAL_REQUIRED`.
5. For updates, call `previewUpdate(installed, candidate)` and `update(...)`.
6. For removal, call `uninstall(...)` with approval.

Never write into a user project without the user's clear consent.

## 5. Use the generic fallback

If the agent has no native Skill system, use `AgentCompatibilityLayer`:

- `fallback(skill)` returns one plain Markdown instruction file.
- `convert(skill, agentId)` uses a registered adapter, or safely falls back.
- `listAgents()` lists adapters. Only generic adapters are verified here.

Tell the user to open the fallback file. A readable Skill is not automatically
an executable Skill.

## 6. Check the result

- Re-read the files you wrote or the state you changed.
- Compare the result to the user's request: paths, names, versions, format.
- If a check fails, fix the cause. Do not hide the error.
- Report what you checked, what passed, and what failed.

## 7. Be honest about limits

- The loader reads and validates packages. It does not execute runtime code.
- External provider calls and Android rendering are outside this Skill. They
  need a configured host. Mark them NOT VERIFIED when you did not test them.
- Do not claim success from a build, a mock, or a plan alone. Say what you saw.
- Do not create fake media, fake screenshots, or fake execution logs.

## Quick reference

| Need | Real API |
| --- | --- |
| Load one package | `new UniversalSkillLoader().load(path)` |
| Load a folder | `loader.loadRepository(dir)` |
| Validate manifest | `validateUniversalManifest(manifest)` |
| Search | `new UniversalSkillRegistry().search(query)` |
| Version check | `new UniversalVersionManager().check(cur, available)` |
| Dependencies | `new UniversalDependencyResolver(...).resolve()` |
| Permissions | `new UniversalPermissionManager(grants).check(required)` |
| Install preview | `new WorkspaceInstaller().preview(skill, ws)` |
| Install | `installer.install(skill, ws, { approved: true })` |
| Fallback | `new AgentCompatibilityLayer().fallback(skill)` |
