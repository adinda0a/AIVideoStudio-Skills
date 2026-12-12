# Universal Skill Format

A Universal Skill is a portable package. It contains metadata, AI instructions, and an optional runtime contract. It does not contain executable TypeScript or Kotlin by default.

## Package layout

```text
my-skill/
  skill.json          # or manifest.json
  SKILL.md            # optional, with YAML frontmatter
  src/                # optional runtime files
```

## Manifest fields

- `id`: unique slug, for example `docs.summarize`.
- `name`: human-readable name.
- `version`: semantic version.
- `description`: at least 10 characters.
- `compatibility`: supported system versions, agents, Node, and operating systems.
- `instructions`: inline text or `{ "path": "SKILL.md" }`.
- `input` and `output`: expected data.
- `dependencies`: skills, capabilities, and packages.
- `requiredCapabilities`: host capabilities that must exist.
- `permissions`: permission strings required by the Skill.
- `examples`: usage examples.
- `documentation`: inline text or path.
- `runtime`: runtime type and entry point. The loader does not execute it.
- `files`: relative files included in the package.
- `integrity`: SHA-256 hashes for files.

## Validation

Use `UniversalSkillLoader.validate(manifest)` or `validateUniversalManifest(manifest)`. Invalid Skills are rejected with a field-level error list.
