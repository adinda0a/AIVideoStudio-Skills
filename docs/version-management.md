# Version management

Universal Skills use semantic versioning.

- `UniversalVersionManager.check(current, available)` reports whether an update exists.
- `previewUpdate(installed, candidate)` returns file changes and compatibility status.
- Updates require approval before files are changed.
- Old versions are not removed before the new version installs successfully.
- `rollbackPlan(installed)` returns the previous version and file list.
- Integrity hashes in `manifest.integrity` are checked during loading.
