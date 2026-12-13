# Universal AI Quick-Start

## Copy-ready instruction for another AI

> Study the Universal AI Skills system using `UNIVERSAL_AI.md` as the primary
> entry point.
>
> Read the linked root `SKILL.md`, main package `SKILL.md`, manifests,
> catalog, architecture documentation, and relevant source implementations.
>
> Inspect the actual repository contents before describing its capabilities.
>
> Do not assume that the repository is empty based on the default branch
> README.
>
> Distinguish implemented functionality from features requiring runtime
> integration, external providers, or API credentials.
>
> Verify important claims against source code and tests.
>
> Do not invent missing functionality.

## Recommended reading order

1. `UNIVERSAL_AI.md` — main entry point.
2. `README.md` — project homepage.
3. `SKILL.md` — root Skill entry point.
4. `skills/universal-ai-skills/SKILL.md` — canonical instructions.
5. `skills/universal-ai-skills/skill.json` — main manifest.
6. `docs/skill-catalog.md` — auto-generated catalog of 87 Skills.
7. `docs/skill-format.md` — package layout and manifest fields.
8. `docs/architecture.md` — system architecture.
9. `docs/universal-skills.md` — Universal Skills overview.
10. `docs/using-skill-md.md` — using SKILL.md in other AI tools.
11. `docs/agent-compatibility.md` — generic adapter and fallback.
12. `docs/installation-guide.md` — preview, install, update, uninstall.
13. `docs/version-management.md` — semantic versioning.
14. `src/universal/` — Universal Skills implementation.
15. `src/skills/` — built-in Skill definitions.
16. `tests/` — test suite.

## How an AI should inspect individual Skills

1. Open the Skill folder (for example `skills/universal-ai-skills/`).
2. Read `SKILL.md` first (frontmatter `name` and `description`, then body).
3. Read `skill.json` or `manifest.json` for metadata, dependencies,
   permissions, and runtime.
4. Check `src/universal/loader.ts` and `src/universal/registry.ts` for how
   loading and discovery work.
5. Verify claims against `tests/universal.test.ts` and other tests.
6. Do not claim a Skill ran unless the host actually ran it.
7. Report what you checked, what passed, and what failed.

## Verify an agent read the instruction

Ask the agent for the Skill `name`, `version`, and one step from the body.
If it cannot answer, the agent did not read the file. Do not mark the
integration verified without this check.