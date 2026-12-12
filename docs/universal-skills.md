# Universal Skills

The Universal Skills system lets a Skill package be discovered, validated, installed, versioned, and read by many AI coding agents. It does not depend on AIVideoStudio runtime modules.

## Main modules

- `src/universal/types.ts`: portable types.
- `src/universal/manifest.ts`: manifest validation.
- `src/universal/loader.ts`: package loading and validation.
- `src/universal/registry.ts`: discovery and search.
- `src/universal/dependencies.ts`: dependency resolution.
- `src/universal/permissions.ts`: permission checks.
- `src/universal/versioning.ts`: semantic versioning and update preview.
- `src/universal/compatibility.ts`: agent adapters and fallback.
- `src/universal/installer.ts`: workspace installation and rollback.
- `src/universal/security.ts`: path validation and secret scanning.

## SKILL.md entry point

- Root `SKILL.md` is the entry point. It points to the main Skill.
- `skills/universal-ai-skills/SKILL.md` holds the canonical instructions.
- `skills/universal-ai-skills/skill.json` holds the manifest.

Use `SKILL.md` in another AI tool by giving the agent the file. To install on an
agent with Agent Skills support, preview then install with approval. For agents
with no Skill support, use the generic Markdown fallback. See
[using-skill-md.md](using-skill-md.md).

## AIVideoStudio integration

AIVideoStudio can consume Universal Skills, but Universal Skills do not require AIVideoStudio. See `examples/aivideostudio-universal`, `examples/generic-docs-tool`, and `examples/generic-data-pipeline`.

## Verify an agent read the instruction

Ask the agent for the Skill `name`, `version`, and one step from the body. If it
cannot answer, the agent did not read the file. Do not mark the integration
verified without this check.
