# Installation guide

## Preview first

```ts
const installer = new WorkspaceInstaller();
const plan = await installer.preview(skill, '/path/to/project');
console.log(plan.files, plan.conflicts);
```

Preview does not write files.

## Install

```ts
const result = await installer.install(skill, '/path/to/project', {
  method: 'copy',
  approved: true,
});
```

Installation requires `approved: true`. Without approval it throws `APPROVAL_REQUIRED`.

## Methods

- `copy`: copies package files.
- `link`: creates a symbolic link when the host supports it.
- `package`: reserved for package-manager based installation.
- `workspace-local`: installs under the target workspace.

## Rollback

If installation fails after files are written, the installer restores the backup when one exists and reports `rolledBack: true`.

## Uninstall

```ts
await installer.uninstall('docs.summarize', '/path/to/project', { approved: true });
```
