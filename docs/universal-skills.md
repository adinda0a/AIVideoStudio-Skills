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

## AIVideoStudio integration

AIVideoStudio can consume Universal Skills, but Universal Skills do not require AIVideoStudio. See `examples/aivideostudio-universal` and `examples/generic-docs-tool`.
